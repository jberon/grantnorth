import { pgTable, uuid, text, numeric, date, timestamp, index } from "drizzle-orm/pg-core";
import { municipalities } from "./tenancy";

export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  sector: text("sector").notNull(),
  budget: numeric("budget", { precision: 16, scale: 2 }).notNull().default("0"),
  fundingRequired: numeric("funding_required", { precision: 16, scale: 2 }).notNull().default("0"),
  matchAvailable: numeric("match_available", { precision: 16, scale: 2 }).notNull().default("0"),
  location: text("location").notNull().default(""),
  timeline: text("timeline").notNull().default(""),
  status: text("status").notNull().default("Planning"),
  startDate: date("start_date", { mode: "string" }),
  endDate: date("end_date", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("project_org_idx").on(t.organizationId)]);
