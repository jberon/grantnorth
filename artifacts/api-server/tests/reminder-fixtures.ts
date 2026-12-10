/** Isolated development fixtures, never production data or real mail recipients. */
import { randomBytes, randomUUID } from "node:crypto";
import { inArray, eq } from "drizzle-orm";
import { db, pool, usersTable, sessionsTable, municipalities, members, reminderDeliveries } from "@workspace/db";
import { PreviewBrowser } from "../../../scripts/test-http.mjs";
import type { WorkspaceContext } from "../src/lib/workspace";
import type { Delivery } from "../src/lib/reminders/content";
import type { MailProvider } from "../src/lib/reminders/provider";
import { MailFailure } from "../src/lib/reminders/provider";

if (!process.env.REPLIT_DEV_DOMAIN?.endsWith(".replit.dev") || process.env.NODE_ENV === "production") throw new Error("Reminder fixtures are restricted to the development preview.");

export class RecordingProvider implements MailProvider {
  sent: { id: string; to: string; text: string }[] = [];
  mode: "success" | "uncertain" | "rate-limit" = "success";
  offline = false;
  found: string | null = null;
  beforeSend: (() => Promise<void>) | null = null;
  async getSender() {
    if (this.offline) throw new MailFailure("retry", "Test-only connection unavailable; no send attempted.");
    return "test-sender@example.invalid";
  }
  async send(_from: string, to: string, id: string, content: { text: string }) {
    await this.beforeSend?.();
    this.sent.push({ id, to, text: content.text });
    if (this.mode === "uncertain") throw new MailFailure("uncertain", "Test-only lost response after possible acceptance.");
    if (this.mode === "rate-limit") throw new MailFailure("retry", "Test-only definite rate-limit rejection.");
    return `test-provider-${id}`;
  }
  async findSent() { return this.found; }
}

export const testRuntime = {
  ready: true, deliveryEnabled: true, scheduler: "reserved-vm" as const,
  publishedUrl: "https://published.example.org", reasons: [], provider: "Gmail" as const,
};
export const day = (date: Date, offset: number) => new Date(date.getTime() + offset * 86400000).toISOString().slice(0, 10);

export async function reminderFixtures() {
  const userIds: string[] = [], sessionIds: string[] = [], orgIds: string[] = [];
  async function user(label: string) {
    const id = `reminder-check-${randomUUID()}`, email = `${id}@example.invalid`, sid = randomBytes(32).toString("hex");
    userIds.push(id); sessionIds.push(sid);
    await db.insert(usersTable).values({ id, email, firstName: "ReminderTest", lastName: label });
    await db.insert(sessionsTable).values({
      sid, expire: new Date(Date.now() + 3600000),
      sess: { user: { id, email, firstName: "ReminderTest", lastName: label, profileImageUrl: null }, access_token: "development-fixture-not-a-provider-token", expires_at: Math.floor(Date.now() / 1000) + 3600 },
    });
    const browser = new PreviewBrowser(); browser.cookies.set("sid", sid);
    return { id, email, browser };
  }
  const admin = await user("Admin"), member = await user("Member"), outsider = await user("Other");
  const [org] = await db.insert(municipalities).values({ name: `REMINDER TEST ONLY ${randomUUID()}`, state: "NC" }).returning();
  const [otherOrg] = await db.insert(municipalities).values({ name: `OTHER TEST ONLY ${randomUUID()}`, state: "NC" }).returning();
  orgIds.push(org.id, otherOrg.id);
  await db.insert(members).values([
    { organizationId: org.id, userId: admin.id, role: "Admin" },
    { organizationId: org.id, userId: member.id, role: "Member" },
    { organizationId: otherOrg.id, userId: outsider.id, role: "Admin" },
  ]);
  for (const u of [admin, member, outsider]) await u.browser.request("/workspace");
  const ctx: WorkspaceContext = { organization: org, organizationId: org.id, userId: admin.id, actor: "Reminder test admin", role: "Admin", isDemo: false };
  const now = new Date(); now.setUTCDate(now.getUTCDate() + 1); now.setUTCHours(10, 0, 0, 0);
  async function seedJob(patch: Partial<typeof reminderDeliveries.$inferInsert> = {}): Promise<Delivery> {
    const [job] = await db.insert(reminderDeliveries).values({
      organizationId: org.id, userId: admin.id, recipientEmail: admin.email, kind: "test",
      dedupeKey: `test-fixture:${randomUUID()}`, scheduledAt: new Date(now.getTime() - 1000),
      nextAttemptAt: new Date(now.getTime() - 1000), expiresAt: new Date(now.getTime() + 86400000), ...patch,
    }).returning();
    return job;
  }
  async function readJob(id: string) {
    const [row] = await db.select().from(reminderDeliveries).where(eq(reminderDeliveries.id, id));
    return row;
  }
  async function cleanup() {
    if (orgIds.length) await db.delete(municipalities).where(inArray(municipalities.id, orgIds));
    if (sessionIds.length) await db.delete(sessionsTable).where(inArray(sessionsTable.sid, sessionIds));
    if (userIds.length) await db.delete(usersTable).where(inArray(usersTable.id, userIds));
    await pool.end();
  }
  return { admin, member, outsider, org, otherOrg, ctx, now, seedJob, readJob, cleanup };
}
