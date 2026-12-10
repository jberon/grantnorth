import { pgTable, uuid, text, numeric, date, index, uniqueIndex } from "drizzle-orm/pg-core";
import { municipalities } from "./tenancy";
import { pipeline } from "./grants";

export const awards = pgTable("grant_awards", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  pipelineId: uuid("pipeline_id").notNull().references(() => pipeline.id, { onDelete: "restrict" }),
  amount: numeric("amount", { precision: 16, scale: 2 }).notNull(),
  awardDate: date("award_date", { mode: "string" }).notNull(),
  periodStart: date("period_start", { mode: "string" }).notNull(),
  periodEnd: date("period_end", { mode: "string" }).notNull(),
  notes: text("notes").notNull().default(""),
  completedDate: date("completed_date", { mode: "string" }),
}, (t) => [index("award_org_idx").on(t.organizationId), uniqueIndex("award_pipeline_unique").on(t.pipelineId)]);

export const expenses = pgTable("award_expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  awardId: uuid("award_id").notNull().references(() => awards.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  amount: numeric("amount", { precision: 16, scale: 2 }).notNull(),
  date: date("date", { mode: "string" }).notNull(),
}, (t) => [index("expense_org_idx").on(t.organizationId)]);

export const milestones = pgTable("award_milestones", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  awardId: uuid("award_id").notNull().references(() => awards.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  dueDate: date("due_date", { mode: "string" }).notNull(),
  deliverable: text("deliverable").notNull().default(""),
  completedDate: date("completed_date", { mode: "string" }),
}, (t) => [index("milestone_org_idx").on(t.organizationId)]);
