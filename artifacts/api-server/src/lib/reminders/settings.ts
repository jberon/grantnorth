import { and, eq } from "drizzle-orm";
import { db, municipalities, usersTable, reminderPreferences, reminderWorkerState } from "@workspace/db";
import { GetReminderSettingsResponse } from "@workspace/api-zod";
import { fail } from "../errors";
import { reminderRuntime } from "./config";
import { normalizedEmail, preferenceDefaults } from "./store";

export async function reminderServiceStatus() {
  const runtime = reminderRuntime();
  const [state] = await db.select().from(reminderWorkerState).where(eq(reminderWorkerState.id, "primary"));
  const reasons = [...runtime.reasons];
  if (runtime.ready) {
    if (process.env.NODE_ENV !== "production") reasons.push("Delivery is disabled in the development preview. Activate and test it on the published Reserved VM deployment.");
    if (!state?.lastSuccessAt || Date.now() - state.lastSuccessAt.getTime() > 5 * 60_000) reasons.push("The reminder worker has no recent successful heartbeat. Scheduling health cannot be confirmed; check the scheduler and sender before requesting new emails.");
    if (state?.lastError) reasons.push(state.lastError);
  }
  return { ...runtime, ready: reasons.length === 0, reasons, lastWorkerAt: state?.lastSuccessAt?.toISOString() ?? null };
}

export async function requireReminderService() {
  const service = await reminderServiceStatus();
  if (!service.ready) fail(503, service.reasons.join(" "));
  return service;
}

export async function reminderSettings(organizationId: string, userId: string) {
  const [[org], [user], [pref], service] = await Promise.all([
    db.select().from(municipalities).where(eq(municipalities.id, organizationId)),
    db.select().from(usersTable).where(eq(usersTable.id, userId)),
    db.select().from(reminderPreferences).where(and(eq(reminderPreferences.organizationId, organizationId), eq(reminderPreferences.userId, userId))),
    reminderServiceStatus(),
  ]);
  const email = normalizedEmail(user?.email);
  return GetReminderSettingsResponse.parse({
    timezone: org?.reminderTimezone ?? null,
    recipientEmail: email, emailVerified: !!email && !!pref?.verifiedAt && pref.verifiedEmail === email,
    verificationExpiresAt: pref?.verificationHash && pref.verificationEmail === email && pref.verificationExpiresAt && pref.verificationExpiresAt > new Date() && pref.verificationAttempts < 5 ? pref.verificationExpiresAt.toISOString() : null,
    preferences: pref ? {
      enabled: pref.enabled, grantDeadlines: pref.grantDeadlines, assignedTasks: pref.assignedTasks,
      reportingMilestones: pref.reportingMilestones, leadDays: pref.leadDays, sendHour: pref.sendHour,
    } : preferenceDefaults,
    service,
  });
}
