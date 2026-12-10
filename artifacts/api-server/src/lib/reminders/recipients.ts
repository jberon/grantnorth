import { randomUUID } from "node:crypto";
import { and, eq, gte, desc } from "drizzle-orm";
import { z } from "zod";
import { db, usersTable, reminderPreferences, reminderDeliveries } from "@workspace/db";
import { type WorkspaceContext, audit } from "../workspace";
import { hashToken } from "../security";
import { fail } from "../errors";
import { constantEqual, verificationCode } from "./content";
import { lockReminderActor, ensurePreferences, normalizedEmail, cancelPending } from "./store";

async function accountEmail(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string) {
  // Also serializes request quotas across different municipal memberships.
  const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).for("update");
  const email = normalizedEmail(user?.email);
  if (!email || !z.string().email().safeParse(email).success) fail(409, "Your signed-in account needs a valid email address before it can receive reminders.");
  return email;
}

export async function queueVerification(ctx: WorkspaceContext, now = new Date()) {
  return db.transaction(async (tx) => {
    await lockReminderActor(tx, ctx);
    const email = await accountEmail(tx, ctx.userId!);
    const previous = await tx.select().from(reminderDeliveries).where(and(
      eq(reminderDeliveries.userId, ctx.userId!), eq(reminderDeliveries.kind, "verification"),
      gte(reminderDeliveries.createdAt, new Date(now.getTime() - 86400000)),
    )).orderBy(desc(reminderDeliveries.createdAt));
    if (previous.length >= 5 || (previous[0] && now.getTime() - previous[0].createdAt.getTime() < 60_000)) fail(429, "Wait at least one minute between verification requests. Up to five are allowed per account per day.");
    const pref = await ensurePreferences(tx, ctx.organizationId, ctx.userId!);
    await cancelPending(tx, ctx.organizationId, "Replaced by a new verification request.", { userId: ctx.userId!, kind: "verification" });
    const id = randomUUID(), expiresAt = new Date(now.getTime() + 15 * 60000);
    const code = verificationCode(id, email, process.env.SESSION_SECRET ?? "");
    const [job] = await tx.insert(reminderDeliveries).values({
      id, organizationId: ctx.organizationId, userId: ctx.userId!, recipientEmail: email, kind: "verification",
      dedupeKey: `verification:${id}`, scheduledAt: now, nextAttemptAt: now, expiresAt, createdAt: now,
    }).returning();
    await tx.update(reminderPreferences).set({
      // Address changes require a new explicit opt-in after verification.
      ...(pref.verifiedEmail !== email ? { enabled: false, enabledAt: null, verifiedEmail: null, verifiedAt: null } : {}),
      verificationHash: hashToken(code), verificationEmail: email, verificationDeliveryId: id,
      verificationExpiresAt: expiresAt, verificationAttempts: 0, updatedAt: now,
    }).where(eq(reminderPreferences.id, pref.id));
    if (pref.verifiedEmail !== email) await cancelPending(tx, ctx.organizationId, "Recipient address changed. Verify and opt in again.", { userId: ctx.userId!, regularOnly: true });
    await audit(tx, ctx, "Requested a reminder-email verification code for the signed-in account", "reminder", job.id);
    return job;
  });
}

export async function confirmVerification(ctx: WorkspaceContext, code: string, now = new Date()) {
  const verified = await db.transaction(async (tx) => {
    await lockReminderActor(tx, ctx);
    const email = await accountEmail(tx, ctx.userId!);
    const pref = await ensurePreferences(tx, ctx.organizationId, ctx.userId!);
    if (!pref.verificationHash || !pref.verificationExpiresAt || pref.verificationExpiresAt <= now || pref.verificationAttempts >= 5 || pref.verificationEmail !== email) return false;
    const correct = constantEqual(pref.verificationHash, hashToken(code));
    await tx.update(reminderPreferences).set(correct ? {
      verifiedEmail: email, verifiedAt: now, verificationHash: null, verificationExpiresAt: null, verificationDeliveryId: null, verificationEmail: null, verificationAttempts: 0, updatedAt: now,
    } : { verificationAttempts: pref.verificationAttempts + 1, updatedAt: now }).where(eq(reminderPreferences.id, pref.id));
    if (correct) await audit(tx, ctx, "Verified the signed-in account's reminder email; opt-in preferences unchanged", "member", ctx.userId!);
    return correct;
  });
  // Throw OUTSIDE the transaction so wrong-attempt counts cannot roll back.
  if (!verified) fail(400, "That verification code is invalid or expired. After five incorrect attempts, request a new code.");
}

export async function queueTest(ctx: WorkspaceContext, requestId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    await lockReminderActor(tx, ctx);
    const email = await accountEmail(tx, ctx.userId!);
    const pref = await ensurePreferences(tx, ctx.organizationId, ctx.userId!);
    if (!pref.verifiedAt || pref.verifiedEmail !== email) fail(409, "Verify your current account email before requesting a test.");
    const key = `test:${ctx.organizationId}:${ctx.userId}:${requestId}`;
    const [existing] = await tx.select().from(reminderDeliveries).where(eq(reminderDeliveries.dedupeKey, key));
    if (existing) return existing;
    const prior = await tx.select({ id: reminderDeliveries.id }).from(reminderDeliveries).where(and(
      eq(reminderDeliveries.userId, ctx.userId!), eq(reminderDeliveries.kind, "test"),
      gte(reminderDeliveries.createdAt, new Date(now.getTime() - 86400000)),
    )).limit(3);
    if (prior.length >= 3) fail(429, "Up to three explicitly requested test emails are allowed per account per day.");
    const [job] = await tx.insert(reminderDeliveries).values({
      organizationId: ctx.organizationId, userId: ctx.userId!, recipientEmail: email, kind: "test", dedupeKey: key,
      scheduledAt: now, nextAttemptAt: now, expiresAt: new Date(now.getTime() + 86400000), createdAt: now,
    }).returning();
    await audit(tx, ctx, "Explicitly requested one generic reminder test email to the verified account", "reminder", job.id);
    return job;
  });
}
