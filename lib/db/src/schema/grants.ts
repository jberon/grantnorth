import { pgTable, uuid, text, jsonb, timestamp, date, index, uniqueIndex } from "drizzle-orm/pg-core";
import type { z } from "zod";
import type { GetGrantResponse } from "@workspace/api-zod";
import { municipalities } from "./tenancy";
import { projects } from "./projects";

export type OpportunitySnapshot = z.infer<typeof GetGrantResponse>;
export const pipelineStages = ["Identified", "Evaluating", "Preparing", "Submitted", "Awarded", "Declined", "Closed"] as const;

// Federal opportunities remain public cache entries, not tenant-owned rows.
export const localGrants = pgTable("local_grants", {
  id: text("id").primaryKey(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<OpportunitySnapshot>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("local_grant_org_idx").on(t.organizationId)]);

export const pipeline = pgTable("grant_pipeline", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  opportunityId: text("opportunity_id").notNull(),
  snapshot: jsonb("snapshot").$type<OpportunitySnapshot>().notNull(),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "restrict" }),
  stage: text("stage", { enum: pipelineStages }).notNull().default("Identified"),
  owner: text("owner").notNull().default(""),
  notes: text("notes").notNull().default(""),
  dueDate: date("due_date", { mode: "string" }),
  submissionDate: date("submission_date", { mode: "string" }),
  decisionDate: date("decision_date", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("pipeline_org_idx").on(t.organizationId),
  uniqueIndex("pipeline_unique_opportunity").on(t.organizationId, t.opportunityId),
]);

export const grantsCache = pgTable("grants_api_cache", {
  key: text("key").primaryKey(),
  data: jsonb("data").$type<unknown>().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
