import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, reminderPreferences, reminderDeliveries, municipalities, tasks, members, usersTable } from "@workspace/db";
import { reminderFixtures, RecordingProvider, testRuntime, day } from "./reminder-fixtures";
import { queueVerification, confirmVerification, queueTest } from "../src/lib/reminders/recipients";
import { planReminders } from "../src/lib/reminders/planner";
import { dispatchOne, recoverLeases, recheckDelivery } from "../src/lib/reminders/worker";
import { cancelPending, lockReminderWorkspace, deliveryView, eligibleDelivery } from "../src/lib/reminders/store";
import { preferenceDefaults } from "../src/lib/reminders/store";

const f = await reminderFixtures(), a = f.admin.browser, b = f.member.browser, c = f.outsider.browser;
const provider = new RecordingProvider();
let checks = 0;
function ok(value: unknown, label: string) { assert.ok(value, label); checks++; }
function status(response: { status: number; data?: unknown }, expected: number, label: string) {
  assert.equal(response.status, expected, `${label}: ${JSON.stringify(response.data)}`); checks++;
}
const tomorrow = day(f.now, 1);
const taskInput = { title: "PRIVATE task title not for email", owner: "ReminderTest Admin", assigneeUserId: f.admin.id, dueDate: tomorrow, status: "Pending", pipelineId: null };
async function makeTask() {
  const response = await a.request("/tasks", { method: "POST", body: taskInput }); status(response, 201, "Create explicitly assigned task");
  return response.data;
}
async function makeGrant() {
  const grant = await a.request("/grants", { method: "POST", body: {
    title: "PRIVATE test notice title", agency: "Test Agency", state: "NC", category: "Water",
    description: "PRIVATE notice narrative", status: "Open", sourceUrl: "https://example.org/test-only",
    deadline: tomorrow, fundingMin: null, fundingMax: null, eligibleApplicantTypes: ["City or township governments"], requiresMatch: null, matchPercent: null,
  } });
  status(grant, 201, "Create isolated manual notice fixture");
  const saved = await a.request("/pipeline", { method: "POST", body: { opportunityId: grant.data.id, notes: "PRIVATE notes" } });
  status(saved, 201, "Save isolated grant fixture");
  return saved.data;
}
async function jobsFor(recordId: string) { return db.select().from(reminderDeliveries).where(eq(reminderDeliveries.recordId, recordId)); }
async function plan() { await planReminders(f.now, f.org.id); }
async function dispatch() { return dispatchOne(provider, testRuntime, f.now, f.org.id); }

try {
  const initial = await a.request("/reminders/settings");
  status(initial, 200, "Settings load");
  ok(initial.data.timezone === null && initial.data.preferences.enabled === false && !initial.data.emailVerified, "No inferred timezone, verification, or opt-in");
  ok(!initial.data.service.ready && !initial.data.service.publishedUrl && initial.data.service.reasons.length, "Unconfigured delivery is honestly blocked");
  status(await a.request("/reminders/verification", { method: "POST", body: { consent: false } }), 400, "Verification requires consent");
  status(await a.request("/reminders/verification", { method: "POST", body: { consent: true } }), 503, "No integration means no verification send or simulated queue");
  status(await a.request("/reminders/test", { method: "POST", body: { consent: true, requestId: randomUUID() } }), 503, "Real test is blocked without activated delivery");
  ok((await a.request("/reminders/deliveries")).data.length === 0, "No fake history created by disabled actions");
  status(await c.request("/reminders/settings", { workspaceId: f.org.id }), 403, "Cross-municipality settings denied");
  status(await c.request("/reminders/deliveries", { workspaceId: f.org.id }), 403, "Cross-municipality history denied");
  status(await b.request("/reminders/timezone", { method: "PUT", body: { timezone: "UTC" } }), 403, "Members cannot change the workspace timezone");
  status(await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "+05:00" } }), 400, "Fixed offset rejected");
  status(await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "America/New_York" }, workspaceId: null }), 428, "Timezone write needs explicit workspace");
  status(await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "America/New_York" }, csrf: false }), 403, "Reminder writes require CSRF");
  status(await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "America/New_York" } }), 200, "Admin explicitly chooses timezone");
  ok((await b.request("/reminders/settings")).data.timezone === "America/New_York", "Workspace clock is shared with members");
  const off = { ...preferenceDefaults, assignedTasks: true, leadDays: [1] };
  status(await a.request("/reminders/settings", { method: "PUT", body: off }), 200, "Preferences can be saved while disabled");
  status(await a.request("/reminders/settings", { method: "PUT", body: { ...off, leadDays: [1, 1] } }), 400, "Duplicate offsets rejected");
  status(await a.request("/reminders/settings", { method: "PUT", body: { ...off, leadDays: [0] } }), 400, "Same-day inferred cutoffs not allowed");
  status(await a.request("/reminders/settings", { method: "PUT", body: { ...off, enabled: true } }), 503, "Opt-in blocked until service activation");
  status(await a.request("/tasks", { method: "POST", body: { ...taskInput, assigneeUserId: f.outsider.id } }), 400, "Task assignee must be a current member");
  const labelOnly = await a.request("/tasks", { method: "POST", body: { ...taskInput, assigneeUserId: null } });
  status(labelOnly, 201, "Legacy owner-label task still works");
  ok(labelOnly.data.assigneeUserId === null, "Matching typed owner text does not infer a recipient");

  // Delivery adapter is replaced ONLY inside this test process. No Gmail calls.
  const verification = await queueVerification(f.ctx);
  await assert.rejects(() => queueVerification(f.ctx), (e: any) => e.status === 429);
  await dispatchOne(provider, testRuntime, new Date(), f.org.id);
  const code = provider.sent.find((s) => s.id === verification.id)?.text.match(/code is (\d{8})/)?.[1];
  ok(code, "Test-only provider captures the real verification template");
  await assert.rejects(() => confirmVerification(f.ctx, "not-code"), (e: any) => e.status === 400);
  const [wrong] = await db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, f.admin.id));
  ok(wrong.verificationAttempts === 1, "Wrong verification attempts persist despite error response");
  await confirmVerification(f.ctx, code!);
  ok((await a.request("/reminders/settings")).data.emailVerified && !(await a.request("/reminders/settings")).data.preferences.enabled, "Verification alone never opts in");
  await assert.rejects(() => confirmVerification(f.ctx, code!), (e: any) => e.status === 400);
  const requestId = randomUUID();
  const [test1, test2] = await Promise.all([queueTest(f.ctx, requestId), queueTest(f.ctx, requestId)]);
  ok(test1.id === test2.id, "Concurrent authorized test retries deduplicate persistently");
  await dispatchOne(provider, testRuntime, new Date(), f.org.id);
  ok(provider.sent.filter((s) => s.id === test1.id).length === 1, "Explicit test request results in only one provider call");

  await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "UTC" } });
  await db.update(reminderPreferences).set({
    enabled: true, enabledAt: new Date(f.now.getTime() - 7 * 86400000), grantDeadlines: true, assignedTasks: true, reportingMilestones: true, leadDays: [1], sendHour: 9,
  }).where(eq(reminderPreferences.userId, f.admin.id));
  const grant = await makeGrant(), awardGrant = await makeGrant(), task = await makeTask();
  const award = await a.request("/awards", { method: "POST", body: { pipelineId: awardGrant.id, amount: 100, awardDate: day(f.now, -1), periodStart: day(f.now, -1), periodEnd: day(f.now, 60), notes: "PRIVATE award notes" } });
  status(award, 201, "Create isolated award");
  const milestone = await a.request(`/awards/${award.data.id}/milestones`, { method: "POST", body: { title: "PRIVATE milestone title", dueDate: tomorrow, deliverable: "PRIVATE attachment description", completedDate: null } });
  status(milestone, 201, "Create reporting milestone");
  await Promise.all([plan(), plan(), plan()]);
  for (const id of [grant.id, task.id, milestone.data.id]) ok((await jobsFor(id)).length === 1, "Concurrent planners use one durable key per source/date/lead");
  ok((await jobsFor(labelOnly.data.id)).length === 0 && (await jobsFor(awardGrant.id)).length === 0, "Label-only tasks and awarded grants do not get deadline reminders");
  const before = provider.sent.length;
  await Promise.all(Array.from({ length: 6 }, () => dispatch()));
  ok(provider.sent.length - before === 3, "Concurrent workers dispatch exactly the three eligible source reminders");
  for (const message of provider.sent.slice(before)) {
    ok(!message.text.includes("PRIVATE") && !message.text.includes("ReminderTest"), "Email has no private titles, notes, deliverables, attachments, or member names");
    ok(message.text.includes("not an exact funder cutoff") && message.text.includes(`workspaceId=${f.org.id}`), "Date-only warning and membership-scoped published link are present");
  }
  await plan();
  ok(!await dispatch(), "Reconciliation cannot resend accepted records");
  ok((await b.request("/reminders/deliveries")).data.length === 0, "Other members cannot see your personal verification/delivery history");
  const firstJob = (await jobsFor(task.id))[0];
  status(await b.request(`/reminders/deliveries/${firstJob.id}/recheck`, { method: "POST" }), 404, "Delivery actions restricted to own recipient records");

  const pending = await makeTask(); await plan();
  const pendingJob = (await jobsFor(pending.id))[0];
  status(await a.request(`/tasks/${pending.id}`, { method: "PUT", body: { ...taskInput, status: "Completed" } }), 200, "Complete assigned task");
  ok((await f.readJob(pendingJob.id)).status === "cancelled", "Task completion cancels its queued reminder atomically");
  const removed = await makeTask(); await plan();
  status(await a.request(`/tasks/${removed.id}`, { method: "DELETE" }), 200, "Delete pending task");
  ok((await jobsFor(removed.id))[0].status === "cancelled", "Deleted task leaves cancellation history");
  const changed = await makeTask(); await plan();
  const oldJob = (await jobsFor(changed.id))[0];
  status(await a.request(`/tasks/${changed.id}`, { method: "PUT", body: { ...taskInput, dueDate: day(f.now, 2) } }), 200, "Change task date");
  await plan();
  ok((await f.readJob(oldJob.id)).status === "cancelled" && (await jobsFor(changed.id)).length === 2, "Date changes cancel old date and create new keyed reminder");
  const toClose = await makeGrant(); await plan();
  await a.request(`/pipeline/${toClose.id}`, { method: "PATCH", body: { stage: "Submitted", submissionDate: day(f.now, 0) } });
  ok((await jobsFor(toClose.id))[0].status === "cancelled", "Recorded submission stops saved-grant deadline reminders");
  const report2 = await a.request(`/awards/${award.data.id}/milestones`, { method: "POST", body: { title: "PRIVATE second report", dueDate: tomorrow, deliverable: "", completedDate: null } }); await plan();
  await a.request(`/milestones/${report2.data.id}`, { method: "PUT", body: { title: "PRIVATE second report", dueDate: tomorrow, deliverable: "", completedDate: day(f.now, 0) } });
  ok((await jobsFor(report2.data.id))[0].status === "cancelled", "Completed reporting milestone cancels email");
  const report3 = await a.request(`/awards/${award.data.id}/milestones`, { method: "POST", body: { title: "PRIVATE third report", dueDate: tomorrow, deliverable: "", completedDate: null } }); await plan();
  await a.request(`/awards/${award.data.id}`, { method: "PATCH", body: { completedDate: day(f.now, 0) } });
  ok((await jobsFor(report3.data.id))[0].status === "cancelled", "Award completion cancels its outstanding milestone emails");

  // The same key moves timezone without doubling any already-accepted record.
  const clockTask = await makeTask(); await plan();
  const clockJob = (await jobsFor(clockTask.id))[0];
  await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "Pacific/Honolulu" } });
  await plan();
  ok((await jobsFor(clockTask.id)).length === 1 && (await f.readJob(clockJob.id)).scheduledAt.getUTCHours() === 19, "Timezone reschedules the unattempted job, not a second email");
  ok((await f.readJob(firstJob.id)).status === "accepted", "Timezone change cannot undo accepted delivery evidence");
  await a.request("/reminders/timezone", { method: "PUT", body: { timezone: "UTC" } });
  await plan();

  // Opt-out stops future sends even when the real provider is unavailable.
  status(await a.request("/reminders/settings", { method: "PUT", body: { ...off, enabled: false } }), 200, "Opt-out works with disconnected service");
  ok((await f.readJob(clockJob.id)).status === "cancelled", "Opt-out cancels queued deadline messages");
  await db.insert(reminderPreferences).values({
    organizationId: f.org.id, userId: f.member.id, enabled: true, enabledAt: new Date(f.now.getTime() - 86400000),
    assignedTasks: true, verifiedEmail: f.member.email, verifiedAt: new Date(), leadDays: [1], sendHour: 9,
  });
  const memberTask = await a.request("/tasks", { method: "POST", body: { ...taskInput, assigneeUserId: f.member.id } }); await plan();
  const memberJob = (await jobsFor(memberTask.data.id))[0]; ok(memberJob, "Explicit assignment to another opted-in member is eligible");
  await a.request(`/members/${f.member.id}`, { method: "DELETE" });
  ok((await f.readJob(memberJob.id)).status === "cancelled", "Member removal cancels all queued mail");
  ok((await db.select().from(reminderPreferences).where(eq(reminderPreferences.userId, f.member.id))).length === 0, "Member removal discards verification and consent");
  const [unassigned] = await db.select().from(tasks).where(eq(tasks.id, memberTask.data.id));
  ok(unassigned.assigneeUserId === null, "Member removal clears explicit task assignment");
  status(await b.request("/reminders/settings", { workspaceId: f.org.id }), 403, "Former member loses reminder record access");
  await db.insert(members).values({ organizationId: f.org.id, userId: f.member.id, role: "Member" });
  ok(!(await b.request("/reminders/settings", { workspaceId: f.org.id })).data.preferences.enabled, "Rejoining never restores earlier opt-in");

  // A network ambiguity is durable and never blindly retried.
  const unknown = await f.seedJob(); provider.mode = "uncertain";
  await dispatch(); provider.mode = "success";
  ok((await f.readJob(unknown.id)).status === "uncertain" && !deliveryView(await f.readJob(unknown.id)).canRetry, "Lost provider response is visible and non-retryable");
  const countUnknown = provider.sent.length;
  await recoverLeases(new Date(f.now.getTime() + 300000), f.org.id);
  await dispatch();
  ok(provider.sent.length === countUnknown, "Worker restart does not resend unknown outcomes");
  await recheckDelivery(await f.readJob(unknown.id), provider, f.now);
  ok((await f.readJob(unknown.id)).status === "uncertain", "No Sent match is not proof a resend is safe");
  provider.found = `test-provider-${unknown.id}`;
  await recheckDelivery(await f.readJob(unknown.id), provider, f.now);
  ok((await f.readJob(unknown.id)).status === "accepted", "Exact provider read-back recovers acceptance without sending");
  provider.found = null;

  const rejected = await f.seedJob(); provider.mode = "rate-limit";
  await dispatch(); provider.mode = "success";
  ok((await f.readJob(rejected.id)).status === "retry" && (await f.readJob(rejected.id)).attempts === 1, "Definite 429 schedules a bounded safe retry");
  await dispatchOne(provider, testRuntime, new Date(f.now.getTime() + 180000), f.org.id);
  ok((await f.readJob(rejected.id)).status === "accepted", "Safe retry can later be accepted");
  const failed = await f.seedJob({ attempts: 4 }); provider.offline = true;
  await dispatch(); provider.offline = false;
  ok((await f.readJob(failed.id)).status === "failed" && deliveryView(await f.readJob(failed.id), f.now).canRetry, "Retry exhaustion is retained and offers only an explicit safe retry");
  await db.update(reminderDeliveries).set({ status: "cancelled" }).where(eq(reminderDeliveries.id, failed.id));
  const expired = await f.seedJob({ expiresAt: new Date(f.now.getTime() - 1) });
  await dispatch(); ok((await f.readJob(expired.id)).status === "expired", "Expired local reminder window is not sent late");
  const stalePreparing = await f.seedJob({ status: "preparing", lockedUntil: new Date(f.now.getTime() - 1), claimId: randomUUID() });
  const staleSending = await f.seedJob({ status: "sending", lockedUntil: new Date(f.now.getTime() - 1), claimId: randomUUID(), senderEmail: "test-sender@example.invalid", attempts: 1 });
  await recoverLeases(f.now, f.org.id);
  ok((await f.readJob(stalePreparing.id)).status === "retry" && (await f.readJob(staleSending.id)).status === "uncertain", "Crash before send is retryable; crash at send boundary is not");
  await dispatch();
  ok(provider.sent.filter((s) => s.id === staleSending.id).length === 0, "Stale sending claim never gets a second provider call");
  const changedEmail = await f.seedJob();
  await db.update(usersTable).set({ email: `new-${f.admin.email}` }).where(eq(usersTable.id, f.admin.id));
  await dispatch(); ok((await f.readJob(changedEmail.id)).status === "cancelled", "Changed account email invalidates the old verified recipient");
  await db.update(usersTable).set({ email: f.admin.email }).where(eq(usersTable.id, f.admin.id));

  // Revocation cannot commit part-way through an authorized send.
  const serialized = await f.seedJob();
  let release!: () => void, began!: () => void;
  const sending = new Promise<void>((resolve) => { began = resolve; });
  const gate = new Promise<void>((resolve) => { release = resolve; });
  provider.beforeSend = async () => { began(); await gate; };
  const inFlight = dispatch(); await sending;
  let mutationCommitted = false;
  const mutation = db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, f.org.id);
    await cancelPending(tx, f.org.id, "Test-only revocation", { userId: f.admin.id });
    mutationCommitted = true;
  });
  await new Promise((resolve) => setTimeout(resolve, 30));
  ok(!mutationCommitted, "Recipient/source changes wait for an already-authorized in-flight send");
  release(); await inFlight; await mutation; provider.beforeSend = null;
  ok((await f.readJob(serialized.id)).status === "accepted", "Durable acceptance survives concurrent cancellation");
  const foreignRecord = await f.seedJob({ kind: "task", recordId: randomUUID(), dueDate: tomorrow, leadDays: 1, timezone: "UTC", sendHour: 9 });
  const eligible = await db.transaction((tx) => eligibleDelivery(tx, foreignRecord, f.now));
  ok(!eligible.allowed, "Missing/unauthorized sources never authorize delivery");
  console.log(`Reminder integration checks passed (${checks}); all provider calls used an isolated in-process recorder. Real emails sent: 0.`);
} finally { await f.cleanup(); }
