import { boolean, date, foreignKey, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { municipalities, members } from "./tenancy";
import { usersTable } from "./auth";

export const reminderPreferences = pgTable("reminder_preferences", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  grantDeadlines: boolean("grant_deadlines").notNull().default(false),
  assignedTasks: boolean("assigned_tasks").notNull().default(false),
  reportingMilestones: boolean("reporting_milestones").notNull().default(false),
  leadDays: jsonb("lead_days").$type<number[]>().notNull().default([7, 1]),
  sendHour: integer("send_hour").notNull().default(9),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  verifiedEmail: text("verified_email"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verificationDeliveryId: uuid("verification_delivery_id"),
  verificationHash: text("verification_hash"),
  verificationEmail: text("verification_email"),
  verificationExpiresAt: timestamp("verification_expires_at", { withTimezone: true }),
  verificationAttempts: integer("verification_attempts").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("reminder_pref_membership_unique").on(t.organizationId, t.userId),
  // Removal/re-joining must never restore an old verification or opt-in.
  foreignKey({ columns: [t.organizationId, t.userId], foreignColumns: [members.organizationId, members.userId] }).onDelete("cascade"),
]);

export const reminderKinds = ["grant", "task", "milestone", "verification", "test"] as const;
export const reminderStatuses = ["queued", "preparing", "sending", "retry", "accepted", "failed", "uncertain", "cancelled", "expired"] as const;
export const reminderDeliveries = pgTable("reminder_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  dedupeKey: text("dedupe_key").notNull().unique(),
  kind: text("kind", { enum: reminderKinds }).notNull(),
  // No cascading source FK: cancellation/delivery evidence survives record removal.
  recordId: uuid("record_id"),
  dueDate: date("due_date", { mode: "string" }),
  leadDays: integer("lead_days"),
  timezone: text("timezone"),
  sendHour: integer("send_hour"),
  recipientEmail: text("recipient_email").notNull(),
  senderEmail: text("sender_email"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull(),
  status: text("status", { enum: reminderStatuses }).notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  claimId: uuid("claim_id"),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  providerMessageId: text("provider_message_id"),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  lastError: text("last_error"),
  retryable: boolean("retryable").notNull().default(false),
  recoveryCheckedAt: timestamp("recovery_checked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("reminder_ready_idx").on(t.status, t.nextAttemptAt),
  index("reminder_history_idx").on(t.organizationId, t.userId, t.createdAt),
  index("reminder_record_idx").on(t.organizationId, t.kind, t.recordId),
]);

export const reminderWorkerState = pgTable("reminder_worker_state", {
  id: text("id").primaryKey(),
  lastTickAt: timestamp("last_tick_at", { withTimezone: true }).notNull(),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  lastError: text("last_error"),
});
