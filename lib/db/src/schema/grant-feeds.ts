import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import type { OpportunitySnapshot } from "./grants";

// Public provider data only. Tenant-specific saved IDs never belong here.
// Keep retrieval history even after data becomes too old to serve.
export const grantFeedCache = pgTable("grant_feed_cache", {
  sourceId: text("source_id").primaryKey(),
  data: jsonb("data").$type<OpportunitySnapshot[] | null>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
  attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull(),
  nextCheckAt: timestamp("next_check_at", { withTimezone: true }).notNull(),
  error: text("error"),
});

export const insertGrantFeedCacheSchema = createInsertSchema(grantFeedCache);
export type GrantFeedCacheRow = typeof grantFeedCache.$inferSelect;
export type InsertGrantFeedCache = typeof grantFeedCache.$inferInsert;
