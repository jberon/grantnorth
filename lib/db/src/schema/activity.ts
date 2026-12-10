import { pgTable, uuid, text, timestamp, index } from "drizzle-orm/pg-core";
import { municipalities } from "./tenancy";

export const activity = pgTable("municipal_activity", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").notNull().references(() => municipalities.id, { onDelete: "cascade" }),
  actor: text("actor").notNull(),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("activity_org_time_idx").on(t.organizationId, t.createdAt)]);
