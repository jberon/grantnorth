import { sql } from 'drizzle-orm';
import { index, integer, jsonb, pgTable, text, timestamp, varchar } from 'drizzle-orm/pg-core';

// Shared session storage: preserve existing sessions during password enrollment.
export const sessionsTable = pgTable(
  'sessions',
  {
    sid: varchar('sid').primaryKey(),
    sess: jsonb('sess').notNull(),
    expire: timestamp('expire').notNull(),
  },
  (table) => [index('IDX_session_expire').on(table.expire)],
);

// Stable application identities. Credentials never replace workspace/member IDs.
export const usersTable = pgTable('users', {
  id: varchar('id')
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  email: varchar('email').unique(),
  firstName: varchar('first_name'),
  lastName: varchar('last_name'),
  profileImageUrl: varchar('profile_image_url'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export type UpsertUser = typeof usersTable.$inferInsert;
export type User = typeof usersTable.$inferSelect;

export const passwordCredentials = pgTable('password_credentials', {
  userId: varchar('user_id').primaryKey().references(() => usersTable.id, { onDelete: 'cascade' }),
  loginEmail: varchar('login_email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  recoveryHash: varchar('recovery_hash', { length: 64 }).notNull(),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// Persistent counters keep brute-force limits effective across server restarts
// and replicas. Keys are hashes, never raw email addresses or IP addresses.
export const authRateLimits = pgTable('auth_rate_limits', {
  key: varchar('key', { length: 64 }).primaryKey(),
  attempts: integer('attempts').notNull().default(1),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
}, (t) => [index('auth_rate_expiry_idx').on(t.resetAt)]);
