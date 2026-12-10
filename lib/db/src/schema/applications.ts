import { pgTable, uuid, text, jsonb, timestamp, integer, boolean, date, index, uniqueIndex } from "drizzle-orm/pg-core";
import type { ApplicationSection, ChecklistItem } from "@workspace/api-zod";
import { municipalities } from "./tenancy";
import { pipeline } from "./grants";

export const applications = pgTable("grant_applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  pipelineId: uuid("pipeline_id").notNull().references(() => pipeline.id, { onDelete: "cascade" }),
  sections: jsonb("sections").$type<ApplicationSection[]>().notNull().default([]),
  checklist: jsonb("checklist").$type<ChecklistItem[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("application_org_idx").on(t.organizationId), uniqueIndex("application_pipeline_unique").on(t.pipelineId)]);

export const documents = pgTable("application_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  size: integer("size").notNull(),
  contentType: text("content_type").notNull(),
  objectPath: text("object_path").notNull().unique(),
  uploaderId: text("uploader_id").notNull(),
  ready: boolean("ready").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("document_org_idx").on(t.organizationId)]);

// Transactional deletion outbox: revoked document access never depends on a
// successful storage network call, and failed byte deletions remain retryable.
export const objectDeletionJobs = pgTable("object_deletion_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  objectPath: text("object_path").notNull().unique(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiRequests = pgTable("ai_draft_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("ai_request_quota_idx").on(t.createdAt, t.organizationId)]);

export const tasks = pgTable("grant_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  pipelineId: uuid("pipeline_id").references(() => pipeline.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  owner: text("owner").notNull().default(""),
  // Deliberately not inferred from the legacy free-text owner.
  assigneeUserId: text("assignee_user_id"),
  dueDate: date("due_date", { mode: "string" }),
  status: text("status", { enum: ["Pending", "Completed"] }).notNull().default("Pending"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("task_org_idx").on(t.organizationId)]);
