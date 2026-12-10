import { pgTable, uuid, text, boolean, integer, timestamp, jsonb, primaryKey, index } from "drizzle-orm/pg-core";
import { usersTable } from "./auth";

export const municipalities = pgTable("municipalities", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  state: text("state").notNull(),
  county: text("county").notNull().default(""),
  population: integer("population").notNull().default(0),
  contactName: text("contact_name").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  contactPhone: text("contact_phone").notNull().default(""),
  address: text("address").notNull().default(""),
  website: text("website").notNull().default(""),
  priorities: jsonb("priorities").$type<string[]>().notNull().default([]),
  applicationInfo: text("application_info").notNull().default(""),
  uei: text("uei").notNull().default(""),
  reminderTimezone: text("reminder_timezone"),
  isDemo: boolean("is_demo").notNull().default(false),
  demoVersion: integer("demo_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const members = pgTable("municipal_members", {
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  role: text("role", { enum: ["Admin", "Member"] }).notNull().default("Member"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.userId] }), index("member_user_idx").on(t.userId)]);

export const invitations = pgTable("municipal_invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  role: text("role", { enum: ["Admin", "Member"] }).notNull(),
  createdBy: text("created_by").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
}, (t) => [index("invitation_org_idx").on(t.organizationId)]);

export const demoSessions = pgTable("demo_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (t) => [index("demo_expiry_idx").on(t.expiresAt)]);
