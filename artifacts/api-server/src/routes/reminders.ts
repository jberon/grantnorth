import { Router, type IRouter } from "express";
import { and, eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db, municipalities, reminderPreferences, reminderDeliveries, usersTable } from "@workspace/db";
import {
  UpdateReminderPreferencesBody, UpdateReminderTimezoneBody, RequestReminderVerificationBody,
  ConfirmReminderVerificationBody, SendReminderTestBody, RetryReminderDeliveryBody, ListReminderDeliveriesResponse,
} from "@workspace/api-zod";
import { context, requireAdmin, audit } from "../lib/workspace";
import { fail, idParam } from "../lib/errors";
import { validTimezone } from "../lib/reminders/calendar";
import { reminderSettings, requireReminderService } from "../lib/reminders/settings";
import { lockReminderActor, ensurePreferences, cancelPending, normalizedEmail, deliveryView, eligibleDelivery, getOwnDelivery } from "../lib/reminders/store";
import { queueVerification, confirmVerification, queueTest } from "../lib/reminders/recipients";
import { planReminders } from "../lib/reminders/planner";
import { gmailProvider } from "../lib/reminders/provider";
import { recheckDelivery } from "../lib/reminders/worker";

const router: IRouter = Router();
router.get("/reminders/settings", async (req, res): Promise<void> => {
  const ctx = context(req);
  res.json(await reminderSettings(ctx.organizationId, ctx.userId!));
});
router.put("/reminders/settings", async (req, res): Promise<void> => {
  const ctx = context(req), input = UpdateReminderPreferencesBody.parse(req.body);
  if (new Set(input.leadDays).size !== input.leadDays.length) fail(400, "Choose distinct reminder offsets.");
  if (input.enabled && !input.grantDeadlines && !input.assignedTasks && !input.reportingMilestones) fail(400, "Choose at least one reminder category or turn reminders off.");
  const settings = await reminderSettings(ctx.organizationId, ctx.userId!);
  // Do not prevent an already opted-in recipient from turning off a category
  // or changing future timing just because the provider is temporarily down.
  if (input.enabled && !settings.preferences.enabled) await requireReminderService();
  await db.transaction(async (tx) => {
    await lockReminderActor(tx, ctx);
    const pref = await ensurePreferences(tx, ctx.organizationId, ctx.userId!);
    const [org] = await tx.select().from(municipalities).where(eq(municipalities.id, ctx.organizationId));
    const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, ctx.userId!)).for("share");
    if (input.enabled && (!org.reminderTimezone || !pref.verifiedAt || !pref.verifiedEmail || pref.verifiedEmail !== normalizedEmail(user?.email))) fail(409, "Verify your current account email and have an administrator choose the workspace timezone before opting in.");
    const unchanged = input.enabled === pref.enabled && input.grantDeadlines === pref.grantDeadlines &&
      input.assignedTasks === pref.assignedTasks && input.reportingMilestones === pref.reportingMilestones &&
      input.sendHour === pref.sendHour && [...input.leadDays].sort((a, b) => a - b).join() === [...pref.leadDays].sort((a, b) => a - b).join();
    if (unchanged) return;
    await tx.update(reminderPreferences).set({
      ...input, leadDays: [...input.leadDays].sort((a, b) => b - a),
      enabledAt: input.enabled ? (pref.enabled ? pref.enabledAt : new Date()) : null, updatedAt: new Date(),
    }).where(eq(reminderPreferences.id, pref.id));
    await cancelPending(tx, ctx.organizationId, input.enabled ? "Reminder preferences changed. Future unattempted reminders will be rescheduled." : "You turned reminders off.", { userId: ctx.userId!, regularOnly: true });
    await audit(tx, ctx, input.enabled ? "Saved explicit personal email-reminder preferences" : "Turned off personal email reminders", "member", ctx.userId!);
  });
  await planReminders(new Date(), ctx.organizationId);
  res.json(await reminderSettings(ctx.organizationId, ctx.userId!));
});
router.put("/reminders/timezone", async (req, res): Promise<void> => {
  const ctx = requireAdmin(req), { timezone } = UpdateReminderTimezoneBody.parse(req.body);
  if (!validTimezone(timezone)) fail(400, "Choose a named IANA timezone such as America/New_York. Fixed UTC offsets are not supported.");
  await db.transaction(async (tx) => {
    await lockReminderActor(tx, ctx, true);
    const [org] = await tx.select().from(municipalities).where(eq(municipalities.id, ctx.organizationId));
    if (org.reminderTimezone === timezone) return;
    await tx.update(municipalities).set({ reminderTimezone: timezone, updatedAt: new Date() }).where(eq(municipalities.id, ctx.organizationId));
    await cancelPending(tx, ctx.organizationId, "Workspace timezone changed. Future unattempted reminders will be rescheduled.", { regularOnly: true });
    await audit(tx, ctx, `Selected ${timezone} as the workspace reminder timezone (not a funder cutoff)`, "municipality", ctx.organizationId);
  });
  await planReminders(new Date(), ctx.organizationId);
  res.json(await reminderSettings(ctx.organizationId, ctx.userId!));
});
router.post("/reminders/verification", async (req, res): Promise<void> => {
  const ctx = context(req), { consent } = RequestReminderVerificationBody.parse(req.body);
  if (consent !== true) fail(400, "Explicit consent to email your account address is required.");
  await requireReminderService();
  res.status(202).json(deliveryView(await queueVerification(ctx)));
});
router.post("/reminders/verification/confirm", async (req, res): Promise<void> => {
  const ctx = context(req), { code } = ConfirmReminderVerificationBody.parse(req.body);
  await confirmVerification(ctx, code);
  res.json(await reminderSettings(ctx.organizationId, ctx.userId!));
});
router.post("/reminders/test", async (req, res): Promise<void> => {
  const ctx = context(req), input = SendReminderTestBody.parse(req.body);
  if (input.consent !== true) fail(400, "Explicit consent to this test email is required.");
  z.string().uuid().parse(input.requestId);
  await requireReminderService();
  res.status(202).json(deliveryView(await queueTest(ctx, input.requestId)));
});
router.get("/reminders/deliveries", async (req, res): Promise<void> => {
  const ctx = context(req);
  const rows = await db.select().from(reminderDeliveries).where(and(eq(reminderDeliveries.organizationId, ctx.organizationId), eq(reminderDeliveries.userId, ctx.userId!)))
    .orderBy(desc(reminderDeliveries.createdAt), desc(reminderDeliveries.id)).limit(100);
  res.json(ListReminderDeliveriesResponse.parse(rows.map((row) => deliveryView(row))));
});
router.post("/reminders/deliveries/:id/retry", async (req, res): Promise<void> => {
  const ctx = context(req), id = idParam(req), { consent } = RetryReminderDeliveryBody.parse(req.body);
  if (consent !== true) fail(400, "Explicit retry consent is required.");
  await requireReminderService();
  const job = await getOwnDelivery(ctx.organizationId, ctx.userId!, id);
  if (!job) fail(404, "Reminder delivery not found.");
  const result = await db.transaction(async (tx) => {
    await lockReminderActor(tx, ctx);
    const eligibility = await eligibleDelivery(tx, job, new Date());
    if (!eligibility.allowed) fail(409, eligibility.reason);
    const [current] = await tx.select().from(reminderDeliveries).where(eq(reminderDeliveries.id, id)).for("update");
    if (!current || !deliveryView(current).canRetry) fail(409, "This message cannot be safely retried. Uncertain or accepted sends are never resent.");
    const [updated] = await tx.update(reminderDeliveries).set({ status: "queued", nextAttemptAt: new Date(), claimId: null, lockedUntil: null, updatedAt: new Date() }).where(eq(reminderDeliveries.id, id)).returning();
    await audit(tx, ctx, "Explicitly retried a definitively rejected reminder delivery", "reminder", id);
    return updated;
  });
  res.json(deliveryView(result));
});
router.post("/reminders/deliveries/:id/recheck", async (req, res): Promise<void> => {
  const ctx = context(req), id = idParam(req);
  const job = await getOwnDelivery(ctx.organizationId, ctx.userId!, id);
  if (!job) fail(404, "Reminder delivery not found.");
  if (job.status !== "uncertain" || !job.senderEmail) { res.json(deliveryView(job)); return; }
  if (job.recoveryCheckedAt && Date.now() - job.recoveryCheckedAt.getTime() < 30_000) fail(429, "Wait 30 seconds before checking Gmail again.");
  try { res.json(deliveryView(await recheckDelivery(job, gmailProvider))); }
  catch { fail(503, "Gmail could not be checked. Reconnect the original sender and try again. No message was resent."); }
});
export default router;
