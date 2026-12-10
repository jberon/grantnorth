import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNull, lt, lte, or, asc } from "drizzle-orm";
import { db, reminderDeliveries, reminderWorkerState } from "@workspace/db";
import { logger } from "../logger";
import { reminderRuntime } from "./config";
import { emailContent, type Delivery } from "./content";
import { eligibleDelivery } from "./store";
import { gmailProvider, MailFailure, type MailProvider } from "./provider";
import { planReminders } from "./planner";

const LEASE_MS = 120_000;
const RETRY_LIMIT = 5;
type Runtime = ReturnType<typeof reminderRuntime>;

/** Database claim, not a process-local flag. Multiple instances/workers can
 * safely run this at once. "sending" is committed BEFORE the external effect.
 */
async function claimNext(now: Date, organizationId?: string) {
  return db.transaction(async (tx) => {
    const [job] = await tx.select().from(reminderDeliveries).where(and(
      inArray(reminderDeliveries.status, ["queued", "retry"]),
      lte(reminderDeliveries.nextAttemptAt, now),
      organizationId ? eq(reminderDeliveries.organizationId, organizationId) : undefined,
    )).orderBy(asc(reminderDeliveries.nextAttemptAt)).limit(1).for("update", { skipLocked: true });
    if (!job) return null;
    const [claimed] = await tx.update(reminderDeliveries).set({
      status: "preparing", claimId: randomUUID(), lockedUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now,
    }).where(eq(reminderDeliveries.id, job.id)).returning();
    return claimed;
  });
}

function failureUpdate(error: MailFailure, attempts: number, now: Date) {
  const uncertain = error.disposition === "uncertain";
  const status = uncertain ? "uncertain" as const :
    error.disposition === "retry" && attempts < RETRY_LIMIT ? "retry" as const : "failed" as const;
  return {
    status, attempts, retryable: !uncertain, lastError: error.message,
    nextAttemptAt: new Date(now.getTime() + Math.min(60, 2 ** Math.min(attempts, 6)) * 60_000),
    claimId: null, lockedUntil: null, updatedAt: now,
  };
}

export async function dispatchOne(provider: MailProvider, runtime: Runtime, now = new Date(), organizationId?: string): Promise<boolean> {
  if (!runtime.ready || !runtime.publishedUrl) return false;
  const job = await claimNext(now, organizationId);
  if (!job) return false;
  let sender: string;
  try { sender = await provider.getSender(); }
  catch (error) {
    const failure = error instanceof MailFailure ? error : new MailFailure("retry", "The sender could not be checked. No send was attempted.");
    await db.update(reminderDeliveries).set(failureUpdate(failure, job.attempts + 1, now))
      .where(and(eq(reminderDeliveries.id, job.id), eq(reminderDeliveries.claimId, job.claimId!), eq(reminderDeliveries.status, "preparing")));
    return true;
  }
  // Commit the uncertain boundary. A crash after this point can only be
  // reconciled by read-back, never by sending a second message.
  const armed = await db.transaction(async (tx) => {
    const eligibility = await eligibleDelivery(tx, job, now);
    const [current] = await tx.select().from(reminderDeliveries).where(eq(reminderDeliveries.id, job.id)).for("update");
    if (!current || current.status !== "preparing" || current.claimId !== job.claimId) return false;
    if (!eligibility.allowed) {
      await tx.update(reminderDeliveries).set({ status: eligibility.expired ? "expired" : "cancelled", lastError: eligibility.reason, claimId: null, lockedUntil: null, retryable: false, updatedAt: now }).where(eq(reminderDeliveries.id, job.id));
      return false;
    }
    await tx.update(reminderDeliveries).set({
      status: "sending", senderEmail: sender, attempts: current.attempts + 1, lockedUntil: new Date(now.getTime() + LEASE_MS), updatedAt: now,
    }).where(eq(reminderDeliveries.id, job.id));
    return true;
  });
  if (!armed) return true;
  await db.transaction(async (tx) => {
    // Hold the membership/consent/source guard until the bounded send returns.
    // A deletion/completion committed before this guard always cancels the send.
    const eligibility = await eligibleDelivery(tx, job, new Date(Math.max(now.getTime(), Date.now())));
    const [current] = await tx.select().from(reminderDeliveries).where(eq(reminderDeliveries.id, job.id)).for("update");
    if (!current || current.status !== "sending" || current.claimId !== job.claimId) return;
    if (!eligibility.allowed) {
      await tx.update(reminderDeliveries).set({ status: eligibility.expired ? "expired" : "cancelled", lastError: eligibility.reason, claimId: null, lockedUntil: null, retryable: false, updatedAt: now }).where(eq(reminderDeliveries.id, job.id));
      return;
    }
    try {
      const id = await provider.send(sender, current.recipientEmail, current.id, emailContent(current, runtime.publishedUrl!, eligibility.path, process.env.SESSION_SECRET ?? ""));
      await tx.update(reminderDeliveries).set({
        status: "accepted", providerMessageId: id, acceptedAt: now, retryable: false, lastError: null, claimId: null, lockedUntil: null, updatedAt: now,
      }).where(eq(reminderDeliveries.id, job.id));
    } catch (error) {
      const failure = error instanceof MailFailure ? error : new MailFailure("uncertain", "The send outcome could not be saved or confirmed. Automatic resending is blocked.");
      await tx.update(reminderDeliveries).set(failureUpdate(failure, current.attempts, now)).where(eq(reminderDeliveries.id, job.id));
    }
  });
  return true;
}

export async function recoverLeases(now = new Date(), organizationId?: string) {
  const scoped = organizationId ? eq(reminderDeliveries.organizationId, organizationId) : undefined;
  await db.update(reminderDeliveries).set({
    status: "retry", nextAttemptAt: now, lastError: "Worker interrupted before sending; safe retry queued.", claimId: null, lockedUntil: null, updatedAt: now,
  }).where(and(eq(reminderDeliveries.status, "preparing"), lt(reminderDeliveries.lockedUntil, now), scoped));
  await db.update(reminderDeliveries).set({
    status: "uncertain", retryable: false, lastError: "Worker interrupted during a send. It may have been accepted; automatic resending is blocked.", claimId: null, lockedUntil: null, updatedAt: now,
  }).where(and(eq(reminderDeliveries.status, "sending"), lt(reminderDeliveries.lockedUntil, now), scoped));
  await db.update(reminderDeliveries).set({
    status: "expired", retryable: false, lastError: "The local reminder day or verification/test window passed. No late email was sent.", updatedAt: now,
  }).where(and(inArray(reminderDeliveries.status, ["queued", "retry", "failed"]), lte(reminderDeliveries.expiresAt, now), scoped));
}

/** Checking Sent is read-only. Absence is never proof it is safe to resend. */
export async function recheckDelivery(job: Delivery, provider: MailProvider, now = new Date()) {
  if (job.status !== "uncertain" || !job.senderEmail) return job;
  const id = await provider.findSent(job.senderEmail, job.recipientEmail, job.id);
  const [updated] = await db.update(reminderDeliveries).set(id ? {
    status: "accepted", providerMessageId: id, acceptedAt: now, recoveryCheckedAt: now, lastError: "Found the exact message in Gmail Sent. Inbox delivery is not confirmed.", retryable: false, updatedAt: now,
  } : {
    recoveryCheckedAt: now, lastError: "No matching message was found in Gmail Sent yet. The outcome is still uncertain; no resend will be attempted.", updatedAt: now,
  }).where(and(eq(reminderDeliveries.id, job.id), eq(reminderDeliveries.status, "uncertain"))).returning();
  return updated ?? job;
}

export async function runReminderTick(options: { provider?: MailProvider; runtime?: Runtime; now?: Date; organizationId?: string; maxJobs?: number } = {}) {
  const provider = options.provider ?? gmailProvider, runtime = options.runtime ?? reminderRuntime(), now = options.now ?? new Date();
  if (!runtime.ready) return;
  await recoverLeases(now, options.organizationId);
  await planReminders(now, options.organizationId);
  const unknown = await db.select().from(reminderDeliveries).where(and(
    eq(reminderDeliveries.status, "uncertain"), or(isNull(reminderDeliveries.recoveryCheckedAt), lt(reminderDeliveries.recoveryCheckedAt, new Date(now.getTime() - 10 * 60000))),
    options.organizationId ? eq(reminderDeliveries.organizationId, options.organizationId) : undefined,
  )).orderBy(asc(reminderDeliveries.recoveryCheckedAt)).limit(5);
  for (const job of unknown) {
    try { await recheckDelivery(job, provider, now); }
    catch { await db.update(reminderDeliveries).set({ recoveryCheckedAt: now, lastError: "Gmail could not be checked. This message remains uncertain and will not be resent." }).where(and(eq(reminderDeliveries.id, job.id), eq(reminderDeliveries.status, "uncertain"))); }
  }
  for (let i = 0; i < (options.maxJobs ?? 25); i++) {
    if (!await dispatchOne(provider, runtime, options.now ?? new Date(), options.organizationId)) break;
  }
}

export function startReminderWorker() {
  const runtime = reminderRuntime();
  // Deliberately no dev-preview sender and no accidental Autoscale timer.
  if (process.env.NODE_ENV !== "production" || !runtime.ready || runtime.scheduler !== "reserved-vm") {
    logger.info("Email reminders are disabled; a connected sender, published URL and Reserved VM activation are required");
    return;
  }
  async function tick() {
    const now = new Date();
    try {
      await db.insert(reminderWorkerState).values({ id: "primary", lastTickAt: now }).onConflictDoUpdate({ target: reminderWorkerState.id, set: { lastTickAt: now } });
      await runReminderTick();
      // Check the actual connection even when there are currently no due jobs.
      await gmailProvider.getSender();
      await db.update(reminderWorkerState).set({ lastSuccessAt: new Date(), lastError: null }).where(eq(reminderWorkerState.id, "primary"));
    } catch (error) {
      logger.error({ errorName: error instanceof Error ? error.name : "UnknownError" }, "Reminder worker failed; see Team & settings");
      await db.update(reminderWorkerState).set({ lastError: "The reminder worker or Gmail connection failed. Check the sender connection and deployment logs. Pending work remains stored." })
        .where(eq(reminderWorkerState.id, "primary")).catch(() => { /* Missing heartbeat remains visible even during a DB outage. */ });
    } finally { setTimeout(() => { void tick(); }, 60_000).unref(); }
  }
  void tick();
}
