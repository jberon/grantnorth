import { and, eq, inArray } from "drizzle-orm";
import { db, municipalities, members, usersTable, reminderPreferences, reminderDeliveries, pipeline, tasks, milestones, awards } from "@workspace/db";
import { ListReminderDeliveriesResponseItem } from "@workspace/api-zod";
import type { Transaction, WorkspaceContext } from "../workspace";
import { fail } from "../errors";
import type { Delivery } from "./content";

export const normalizedEmail = (value: string | null | undefined) => value?.trim().toLowerCase() || null;
export const preferenceDefaults = { enabled: false, grantDeadlines: false, assignedTasks: false, reportingMilestones: false, leadDays: [7, 1], sendHour: 9 };
export const regularKinds = ["grant", "task", "milestone"] as const;

/** Source/preference/member mutations take this lock before their other writes.
 * Send-time authorization holds a shared lock until the bounded provider call
 * finishes. Thus revocation/completion and a send have a definite ordering.
 */
export async function lockReminderWorkspace(tx: Transaction, organizationId: string) {
  await tx.select({ id: municipalities.id }).from(municipalities).where(eq(municipalities.id, organizationId)).for("update");
}

export async function lockReminderActor(tx: Transaction, ctx: WorkspaceContext, admin = false) {
  await lockReminderWorkspace(tx, ctx.organizationId);
  const [member] = await tx.select().from(members).where(and(eq(members.organizationId, ctx.organizationId), eq(members.userId, ctx.userId!))).for("share");
  if (!member || (admin && member.role !== "Admin")) fail(403, "Your current municipality membership does not authorize this change.");
}

export async function ensurePreferences(tx: Transaction, organizationId: string, userId: string) {
  await tx.insert(reminderPreferences).values({ organizationId, userId }).onConflictDoNothing();
  const [row] = await tx.select().from(reminderPreferences)
    .where(and(eq(reminderPreferences.organizationId, organizationId), eq(reminderPreferences.userId, userId))).for("update");
  return row;
}

export async function cancelPending(
  tx: Transaction, organizationId: string, reason: string,
  filter: { userId?: string; kind?: Delivery["kind"]; recordIds?: string[]; regularOnly?: boolean } = {},
) {
  if (filter.recordIds?.length === 0) return;
  await tx.update(reminderDeliveries).set({ status: "cancelled", lastError: reason, claimId: null, lockedUntil: null, retryable: false, updatedAt: new Date() }).where(and(
    eq(reminderDeliveries.organizationId, organizationId),
    inArray(reminderDeliveries.status, ["queued", "preparing", "retry", "failed"]),
    filter.userId ? eq(reminderDeliveries.userId, filter.userId) : undefined,
    filter.kind ? eq(reminderDeliveries.kind, filter.kind) : undefined,
    filter.recordIds ? inArray(reminderDeliveries.recordId, filter.recordIds) : undefined,
    filter.regularOnly ? inArray(reminderDeliveries.kind, [...regularKinds]) : undefined,
  ));
}

export function deliveryView(row: Delivery, now = new Date()) {
  return ListReminderDeliveriesResponseItem.parse({
    ...row, scheduledAt: row.scheduledAt.toISOString(), createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    canRetry: row.status === "failed" && row.retryable && row.expiresAt > now && row.attempts < 10,
    canRecheck: row.status === "uncertain" && !!row.senderEmail,
  });
}

type Eligibility = { allowed: true; path: string } | { allowed: false; reason: string; expired?: boolean };
/** Always read LIVE authorized membership, current account address, consent,
 * source status/date and clock. No cached workspace context can authorize mail.
 * Caller holds this transaction across the actual network call.
 */
export async function eligibleDelivery(tx: Transaction, job: Delivery, now: Date): Promise<Eligibility> {
  if (job.expiresAt <= now) return { allowed: false, expired: true, reason: "The reminder's local send day or verification/test window passed. No late email will be sent." };
  const [org] = await tx.select().from(municipalities).where(eq(municipalities.id, job.organizationId)).for("share");
  if (!org || org.isDemo) return { allowed: false, reason: "The municipality is no longer available." };
  const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, job.userId)).for("share");
  const [member] = await tx.select().from(members).where(and(eq(members.organizationId, job.organizationId), eq(members.userId, job.userId))).for("share");
  const [pref] = await tx.select().from(reminderPreferences).where(and(eq(reminderPreferences.organizationId, job.organizationId), eq(reminderPreferences.userId, job.userId))).for("share");
  if (!member || !pref) return { allowed: false, reason: "Municipality membership was removed. A new membership must verify and opt in again." };
  if (normalizedEmail(user?.email) !== job.recipientEmail) return { allowed: false, reason: "The account email changed. Verify the new address before receiving reminders." };
  if (job.kind === "verification") {
    if (pref.verificationDeliveryId !== job.id || !pref.verificationHash || pref.verificationEmail !== job.recipientEmail ||
        !pref.verificationExpiresAt || pref.verificationExpiresAt <= now || pref.verificationAttempts >= 5) return { allowed: false, reason: "This verification request expired or was replaced." };
    return { allowed: true, path: "/settings" };
  }
  if (!pref.verifiedAt || pref.verifiedEmail !== job.recipientEmail) return { allowed: false, reason: "The recipient is no longer verified." };
  if (job.kind === "test") return { allowed: true, path: "/settings" };
  if (!pref.enabled || (job.kind === "grant" && !pref.grantDeadlines) || (job.kind === "task" && !pref.assignedTasks) || (job.kind === "milestone" && !pref.reportingMilestones)) {
    return { allowed: false, reason: "You turned off these reminders." };
  }
  if (!org.reminderTimezone || org.reminderTimezone !== job.timezone || pref.sendHour !== job.sendHour || !pref.leadDays.includes(job.leadDays!)) {
    return { allowed: false, reason: "The reminder preferences or workspace timezone changed." };
  }
  if (job.kind === "grant") {
    const [record] = await tx.select().from(pipeline).where(and(eq(pipeline.id, job.recordId!), eq(pipeline.organizationId, job.organizationId)));
    if (!record || !["Identified", "Evaluating", "Preparing"].includes(record.stage) || record.dueDate !== job.dueDate) {
      return { allowed: false, reason: "The saved grant was submitted, closed, removed, or its date changed." };
    }
    return { allowed: true, path: `/pipeline/${record.id}` };
  }
  if (job.kind === "task") {
    const [record] = await tx.select().from(tasks).where(and(eq(tasks.id, job.recordId!), eq(tasks.organizationId, job.organizationId)));
    if (!record || record.status !== "Pending" || record.assigneeUserId !== job.userId || record.dueDate !== job.dueDate) {
      return { allowed: false, reason: "The task was completed, removed, reassigned, or its date changed." };
    }
    return { allowed: true, path: `/tasks#task-${record.id}` };
  }
  const [record] = await tx.select({ milestone: milestones, award: awards }).from(milestones)
    .innerJoin(awards, and(eq(awards.id, milestones.awardId), eq(awards.organizationId, milestones.organizationId)))
    .where(and(eq(milestones.id, job.recordId!), eq(milestones.organizationId, job.organizationId)));
  if (!record || record.milestone.completedDate || record.award.completedDate || record.milestone.dueDate !== job.dueDate) {
    return { allowed: false, reason: "The reporting milestone or award was completed, removed, or its date changed." };
  }
  return { allowed: true, path: `/awards/${record.award.id}` };
}

export async function getOwnDelivery(organizationId: string, userId: string, id: string) {
  const [row] = await db.select().from(reminderDeliveries).where(and(
    eq(reminderDeliveries.id, id), eq(reminderDeliveries.organizationId, organizationId), eq(reminderDeliveries.userId, userId),
  ));
  return row;
}
