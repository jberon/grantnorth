import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, municipalities, members, usersTable, reminderPreferences, reminderDeliveries, pipeline, tasks, milestones, awards } from "@workspace/db";
import { reminderKey, reminderSchedule, validTimezone } from "./calendar";
import { normalizedEmail } from "./store";

/** Stateless reconciliation: the database stores all future work and delivery
 * decisions. Concurrent planners converge on the same unique key. A restart
 * needs no in-memory timers for individual records.
 */
export async function planReminders(now = new Date(), onlyOrganizationId?: string) {
  const organizations = await db.select({ id: municipalities.id }).from(municipalities)
    .where(and(eq(municipalities.isDemo, false), onlyOrganizationId ? eq(municipalities.id, onlyOrganizationId) : undefined));
  let planned = 0;
  for (const { id: orgId } of organizations) {
    await db.transaction(async (tx) => {
      const [org] = await tx.select().from(municipalities).where(eq(municipalities.id, orgId)).for("share");
      if (!org?.reminderTimezone || !validTimezone(org.reminderTimezone)) return;
      const recipients = await tx.select({ pref: reminderPreferences, email: usersTable.email }).from(reminderPreferences)
        .innerJoin(members, and(eq(members.organizationId, reminderPreferences.organizationId), eq(members.userId, reminderPreferences.userId)))
        .innerJoin(usersTable, eq(usersTable.id, members.userId))
        .where(and(eq(reminderPreferences.organizationId, orgId), eq(reminderPreferences.enabled, true)));
      if (!recipients.length) return;
      // A transaction owns one PostgreSQL connection: don't issue concurrent
      // client.query calls even though the three SELECTs are independent.
      const saved = await tx.select({ id: pipeline.id, dueDate: pipeline.dueDate }).from(pipeline)
        .where(and(eq(pipeline.organizationId, orgId), inArray(pipeline.stage, ["Identified", "Evaluating", "Preparing"])));
      const todo = await tx.select({ id: tasks.id, dueDate: tasks.dueDate, assigneeUserId: tasks.assigneeUserId }).from(tasks)
        .where(and(eq(tasks.organizationId, orgId), eq(tasks.status, "Pending")));
      const reporting = await tx.select({ id: milestones.id, dueDate: milestones.dueDate }).from(milestones)
        .innerJoin(awards, and(eq(awards.id, milestones.awardId), eq(awards.organizationId, milestones.organizationId)))
        .where(and(eq(milestones.organizationId, orgId), isNull(milestones.completedDate), isNull(awards.completedDate)));
      for (const { pref, email: accountEmail } of recipients) {
        const email = normalizedEmail(accountEmail);
        if (!email || !pref.verifiedAt || pref.verifiedEmail !== email || !pref.enabledAt) continue;
        const sources = [
          ...(pref.grantDeadlines ? saved.map((s) => ({ ...s, kind: "grant" as const })) : []),
          ...(pref.assignedTasks ? todo.filter((t) => t.assigneeUserId === pref.userId).map((s) => ({ ...s, kind: "task" as const })) : []),
          ...(pref.reportingMilestones ? reporting.map((s) => ({ ...s, kind: "milestone" as const })) : []),
        ];
        for (const source of sources) {
          if (!source.dueDate) continue;
          for (const lead of pref.leadDays) {
            const schedule = reminderSchedule(source.dueDate, lead, pref.sendHour, org.reminderTimezone);
            // Only future opt-in work, with same-local-day catch-up after outages.
            // A date-only notice does not imply a deadline at midnight.
            if (schedule.scheduledAt < pref.enabledAt || schedule.expiresAt <= now ||
                schedule.scheduledAt.getTime() > now.getTime() + 31 * 86400000) continue;
            const values = {
              organizationId: orgId, userId: pref.userId, kind: source.kind, recordId: source.id,
              dedupeKey: reminderKey(orgId, pref.userId, source.kind, source.id, source.dueDate, lead),
              dueDate: source.dueDate, leadDays: lead, timezone: org.reminderTimezone, sendHour: pref.sendHour,
              recipientEmail: email, ...schedule, nextAttemptAt: schedule.scheduledAt,
            };
            await tx.insert(reminderDeliveries).values(values).onConflictDoUpdate({
              target: reminderDeliveries.dedupeKey,
              set: { ...schedule, nextAttemptAt: schedule.scheduledAt, timezone: org.reminderTimezone, sendHour: pref.sendHour, recipientEmail: email, status: "queued", lastError: null, claimId: null, lockedUntil: null, updatedAt: now },
              // Never overwrite a claimed, attempted, accepted or ambiguous send.
              setWhere: and(eq(reminderDeliveries.attempts, 0), inArray(reminderDeliveries.status, ["queued", "cancelled", "expired"]), isNull(reminderDeliveries.providerMessageId),
                sql`(${reminderDeliveries.status} <> 'queued' OR ${reminderDeliveries.scheduledAt} <> ${schedule.scheduledAt.toISOString()}::timestamptz OR ${reminderDeliveries.recipientEmail} <> ${email})`),
            });
            planned++;
          }
        }
      }
    });
  }
  return planned;
}
