import { Temporal } from "@js-temporal/polyfill";
import { createHash } from "node:crypto";

/** Accept named IANA zones, not fixed offsets that lose DST or browser guesses. */
export function validTimezone(value: string): boolean {
  if (value !== "UTC" && !value.includes("/")) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    Temporal.Now.zonedDateTimeISO(value);
    return true;
  } catch { return false; }
}

export function localDate(now: Date, timezone: string): string {
  return Temporal.Instant.fromEpochMilliseconds(now.getTime()).toZonedDateTimeISO(timezone).toPlainDate().toString();
}

/** Calendar subtraction, not 24-hour arithmetic across DST boundaries.
 * "compatible": skipped hour moves forward; repeated hour uses the earlier
 * occurrence. This is the reminder clock, NEVER an inferred funder cutoff.
 */
export function reminderSchedule(dueDate: string, leadDays: number, hour: number, timezone: string) {
  if (!validTimezone(timezone) || !Number.isInteger(leadDays) || leadDays < 1 || leadDays > 30 || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new Error("Invalid reminder schedule");
  }
  const day = Temporal.PlainDate.from(dueDate).subtract({ days: leadDays });
  const at = day.toPlainDateTime({ hour }).toZonedDateTime(timezone, { disambiguation: "compatible" });
  const end = day.add({ days: 1 }).toZonedDateTime(timezone);
  return { scheduledAt: new Date(at.epochMilliseconds), expiresAt: new Date(end.epochMilliseconds) };
}

export function reminderKey(orgId: string, userId: string, kind: string, recordId: string, dueDate: string, leadDays: number) {
  // Changing the clock/timezone or opting out and back in must not resend an
  // already attempted/accepted reminder for the same record/date/lead time.
  return createHash("sha256").update(JSON.stringify([orgId, userId, kind, recordId, dueDate, leadDays])).digest("hex");
}
