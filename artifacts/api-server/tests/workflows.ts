/**
 * Development-only integration verification. Fixtures create expiring server
 * sessions directly in the DEV database; auth middleware is unchanged.
 * This tests authorization, not password verification (see local-auth.ts).
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, usersTable, sessionsTable, municipalities, projects, awards, documents, localGrants } from "@workspace/db";
import { PreviewBrowser, base } from "../../../scripts/test-http.mjs";
import { assessMatch } from "../src/lib/matching";
import { today } from "../src/lib/grants-gov";
import { queueObjectDeletion, processObjectDeletions } from "../src/lib/document-storage";

if (!process.env.REPLIT_DEV_DOMAIN?.endsWith(".replit.dev") || process.env.NODE_ENV === "production") throw new Error("Development preview only.");
let checks = 0;
const orgIds: string[] = [], users: string[] = [], sessions: string[] = [];
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const status = (result: { status: number }, expected: number, message: string) => { assert.equal(result.status, expected, message); checks++; };
// Freeze the grant calendar date for this run. UTC "yesterday" is still today
// in Eastern time after UTC midnight, so it is not reliably an expired notice.
const fixtureDate = today();
const day = (offset: number) => {
  const d = new Date(`${fixtureDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
async function fixture(label: string) {
  const userId = `verify-${randomUUID()}`, sid = randomBytes(32).toString("hex");
  users.push(userId); sessions.push(sid);
  await db.insert(usersTable).values({ id: userId, firstName: "Verification", lastName: label });
  await db.insert(sessionsTable).values({
    sid, expire: new Date(Date.now() + 3600000),
    sess: { user: { id: userId, email: null, firstName: "Verification", lastName: label, profileImageUrl: null }, access_token: "development-fixture-not-a-provider-token", expires_at: Math.floor(Date.now() / 1000) + 3600 },
  });
  const browser = new PreviewBrowser(); browser.cookies.set("sid", sid);
  const workspace = await browser.request("/workspace");
  status(workspace, 200, "Authenticated onboarding workspace");
  ok(workspace.data.needsOnboarding && !workspace.data.isDemo, "New real account never inherits demo records");
  return { browser, userId };
}
const municipalInput = (name: string) => ({ name, state: "NC", county: "Verification", population: 10000, contactName: "Municipal verification", contactEmail: "office@example.org", contactPhone: "", address: "", website: "", priorities: ["Water"], applicationInfo: "Verification-only municipal facts; not a real municipality.", uei: "" });
const projectInput = { title: "Verification Water Project", description: "Replace water pipes. No beneficiary estimates have been verified.", sector: "Water", budget: 100000.25, fundingRequired: 75000.25, matchAvailable: 25000, location: "Verification district", timeline: "12 months", status: "Seeking funding", startDate: day(10), endDate: day(375) };
const grantInput = { title: "Verification manual opportunity", agency: "Example Agency", state: "NC", category: "Water", description: "Manual verification record. This is not a real funding opportunity.", status: "Open", sourceUrl: "https://example.org/verification", deadline: day(90), fundingMin: 10000, fundingMax: 100000, eligibleApplicantTypes: ["City or township governments"], requiresMatch: false, matchPercent: null };
let applicationId: string | undefined;

try {
  const admin = await fixture("Admin"), member = await fixture("Member");
  const a = admin.browser, b = member.browser;
  const org = await a.request("/municipalities", { method: "POST", body: municipalInput("Verification municipality A") });
  status(org, 201, "Create real municipality"); orgIds.push(org.data.id);
  await a.request("/workspace");
  ok((await a.request("/projects")).data.length === 0 && (await a.request("/pipeline")).data.length === 0, "Real municipality starts with no example data");
  const emptyDashboard = await a.request("/dashboard");
  ok(emptyDashboard.data.applicationCount === 0 && emptyDashboard.data.activeApplications === 0, "A new municipality has no started or active applications");
  for (const path of ["/applications", "/awards", "/tasks", "/grants?source=state&status=all"]) {
    const result = await a.request(path);
    ok((Array.isArray(result.data) ? result.data : result.data.items).length === 0, "All real workspace collections begin empty");
  }
  status(await a.request("/projects", { method: "POST", body: projectInput, csrf: false }), 403, "CSRF header required");
  const validCsrf = a.cookies.get("mg_csrf");
  a.cookies.set("mg_csrf", "é".repeat(64));
  status(await a.request("/projects", { method: "POST", body: projectInput }), 403, "Non-ASCII CSRF token is rejected instead of causing a server error");
  a.cookies.set("mg_csrf", validCsrf);
  status(await a.request("/projects", { method: "POST", body: projectInput, origin: "https://untrusted.example" }), 403, "Cross-origin mutations blocked");
  status(await a.request("/projects", { method: "POST", body: projectInput, workspaceId: null }), 428, "Writes without the visible municipality selector fail closed");
  status(await a.request("/projects", { method: "POST", body: { ...projectInput, fundingRequired: 200000 } }), 400, "Invalid project financial amounts rejected");
  status(await a.request("/projects", { method: "POST", body: { ...projectInput, startDate: "2026-02-30" } }), 400, "Invalid calendar date rejected");
  status(await a.request(`/members/${admin.userId}`, { method: "PATCH", body: { role: "Member" } }), 409, "Cannot demote last admin");
  status(await a.request(`/members/${admin.userId}`, { method: "DELETE" }), 409, "Cannot remove last admin");
  const invite = await a.request("/invitations", { method: "POST", body: { role: "Member" } });
  status(invite, 201, "Admin creates invite");
  status(await b.request("/invitations/join", { method: "POST", body: { code: invite.data.code } }), 200, "Single-use invite joins municipality");
  status(await b.request("/invitations/join", { method: "POST", body: { code: invite.data.code } }), 400, "Invitation reuse rejected");
  ok((await b.request("/workspace")).data.role === "Member", "Invited member has the intended role");
  status(await b.request("/municipality", { method: "PUT", body: municipalInput("Unauthorized profile change") }), 403, "Member cannot alter municipal profile");
  status(await b.request("/invitations", { method: "POST", body: { role: "Admin" } }), 403, "Member cannot grant administrator access");
  status(await b.request(`/members/${admin.userId}`, { method: "PATCH", body: { role: "Member" } }), 403, "Member cannot change roles");

  const project = await a.request("/projects", { method: "POST", body: projectInput });
  status(project, 201, "Create real project"); const pid = project.data.id;
  ok(project.data.budget === 100000.25, "Project cents preserved");
  status(await b.request(`/projects/${pid}`, { method: "DELETE" }), 403, "Member cannot delete project");
  const grant = await a.request("/grants", { method: "POST", body: grantInput });
  status(grant, 201, "Create manual source record"); const gid = grant.data.id;
  ok(grant.data.source === "state" && !grant.data.isDemo && grant.data.warning.includes("Manually"), "Manual source provenance is explicit");
  status(await b.request(`/grants/${gid}`, { method: "PUT", body: { ...grantInput, description: "Staff-updated source text, still not independently verified." } }), 200, "Member edits manual opportunity");
  const imported = await a.request("/grants/import", { method: "POST", body: { csv: `title,agency,state,category,description,deadline,fundingMin,fundingMax,requiresMatch\nInvalid,Verification,NC,Water,Verification only,not-a-date,,,,\nValid,Verification,NC,Water,Verification only,${day(90)},,,` } });
  ok((imported.status === 200 && imported.data.imported === 0 && imported.data.errors.length > 0) || imported.status === 400, "Invalid CSV never imports partial data");
  const goodImport = await a.request("/grants/import", { method: "POST", body: { csv: `title,agency,state,category,description,deadline,fundingMin,fundingMax,requiresMatch\nVerification CSV record,Verification,NC,Water,Isolated temporary test record,${day(90)},,,` } });
  ok(goodImport.status === 200 && goodImport.data.imported === 1 && goodImport.data.errors.length === 0, "CSV imports staff-provided records");
  const importedRow = (await a.request("/grants?source=state&status=all&q=Verification%20CSV")).data.items[0];
  ok(importedRow.fundingMin === null && importedRow.fundingMax === null && importedRow.requiresMatch === null, "Unknown CSV amounts and match are not fabricated");
  status(await a.request(`/grants/${importedRow.id}`, { method: "DELETE" }), 200, "Imported manual record can be removed");
  const federal = await a.request("/grants?q=water&source=federal&status=posted&page=1&pageSize=2");
  ok(federal.status === 200 && federal.data.items.length > 0, "Live Grants.gov search returns real results");
  ok(federal.data.items.every((g: any) => g.source === "federal" && !g.isDemo && g.fundingMax === null && g.sourceUrl), "Search does not fabricate absent amounts");
  const page2 = await a.request("/grants?q=water&source=federal&status=posted&page=2&pageSize=2");
  ok(page2.status === 200 && page2.data.items[0].id !== federal.data.items[0].id, "Federal pagination works");
  const repeated = await a.request("/grants?q=water&source=federal&status=posted&page=1&pageSize=2");
  ok(repeated.data.cacheStatus === "cached" && repeated.data.lastUpdated === federal.data.lastUpdated, "Cache provenance and retrieval time stay truthful");
  const federalDetail = await a.request(`/grants/${federal.data.items[0].id}`);
  ok(federalDetail.status === 200 && federalDetail.data.description.length > 20 && federalDetail.data.lastCheckedAt && federalDetail.data.warning, "Live federal details include source evidence");
  const saved = await a.request("/pipeline", { method: "POST", body: { opportunityId: gid, projectId: pid, owner: "Verification staff", notes: "Verification" } });
  status(saved, 201, "Save grant with project"); const rid = saved.data.id;
  ok((await a.request("/pipeline", { method: "POST", body: { opportunityId: gid } })).data.id === rid, "Saving same opportunity is idempotent");
  status(await a.request(`/projects/${pid}`, { method: "DELETE" }), 409, "Linked project cannot be deleted");
  status(await a.request(`/grants/${gid}`, { method: "DELETE" }), 409, "Saved manual source cannot be deleted");
  status(await a.request(`/pipeline/${rid}`, { method: "PATCH", body: { stage: "Awarded" } }), 409, "Cannot invent an award from a stage change");
  status(await a.request(`/pipeline/${rid}`, { method: "PATCH", body: { stage: "Evaluating", owner: "Assigned staff", notes: "Check requirements", dueDate: day(60) } }), 200, "Update stage, owner, notes and deadline");
  const app = await a.request("/applications", { method: "POST", body: { pipelineId: rid } });
  status(app, 201, "Create application"); applicationId = app.data.id;
  ok(app.data.pipeline.stage === "Preparing" && app.data.sections.length === 6, "Application initializes editable sections and preparation stage");
  const preparingDashboard = await a.request("/dashboard");
  ok(preparingDashboard.data.applicationCount === 1 && preparingDashboard.data.activeApplications === 1, "Starting an application completes the setup count and counts it in preparation");
  const sections = app.data.sections.map((s: any, i: number) => i === 0 ? { ...s, content: "Verified editable content.", reviewed: true } : s);
  const checklist = [...app.data.checklist, { id: "verify-custom", title: "Custom agency attachment", done: false }];
  const edited = await a.request(`/applications/${applicationId}`, { method: "PATCH", body: { sections, checklist, revision: app.data.revision } });
  status(edited, 200, "Save reviewed section and custom checklist");
  ok(edited.data.sections[0].reviewed && edited.data.checklist.at(-1).title === "Custom agency attachment", "Review/checklist state persists");
  status(await b.request(`/applications/${applicationId}`, { method: "PATCH", body: { sections: app.data.sections, revision: app.data.revision } }), 409, "A stale editor cannot silently overwrite the newer draft");
  ok((await a.request(`/applications/${applicationId}`)).data.sections[0].content === "Verified editable content.", "Conflict rejection preserves the saved text");
  status(await a.request(`/applications/${applicationId}`, { method: "PATCH", body: { sections } }), 400, "Draft writes require a loaded revision");
  const raced = await Promise.all([a, b].map((browser, i) => browser.request(`/applications/${applicationId}`, {
    method: "PATCH", body: { checklist: [...edited.data.checklist, { id: `race-${i}`, title: `Concurrent verification edit ${i}`, done: false }], revision: edited.data.revision },
  })));
  ok(raced.filter((r) => r.status === 200).length === 1 && raced.filter((r) => r.status === 409).length === 1, "Concurrent saves serialize; exactly one loaded revision wins");
  const exported = await a.request(`/applications/${applicationId}/export`);
  status(exported, 200, "Export draft"); ok(exported.headers.get("content-disposition")?.includes("attachment") && exported.data.includes("Verified editable content.") && exported.data.includes("not a submitted application"), "Export is attachment and explicitly not a submission");
  const printable = await a.request(`/applications/${applicationId}/export?format=html&workspaceId=${org.data.id}`);
  ok(printable.status === 200 && printable.headers.get("content-type")?.includes("text/html") && printable.data.includes("Print / Save as PDF") && printable.data.includes("Verified editable content."), "Printable document exports saved data");
  ok(printable.headers.get("content-security-policy")?.includes("script-src 'nonce-") && printable.data.includes("HUMAN REVIEW REQUIRED"), "Print export protects executable content and retains review warnings");

  const taskInput = { title: "Verify cost schedule", owner: "Assigned staff", dueDate: day(5), status: "Pending", pipelineId: rid };
  const task = await a.request("/tasks", { method: "POST", body: taskInput });
  status(task, 201, "Create assigned task"); const tid = task.data.id;
  const doneTask = await b.request(`/tasks/${tid}`, { method: "PUT", body: { ...taskInput, status: "Completed" } });
  status(doneTask, 200, "Member completes task"); ok(doneTask.data.completedAt, "Completion timestamp saved");
  status(await a.request(`/pipeline/${rid}`, { method: "PATCH", body: { stage: "Submitted", submissionDate: day(-2) } }), 200, "Record external submission");
  const submittedDashboard = await a.request("/dashboard");
  ok(submittedDashboard.data.applicationCount === 1 && submittedDashboard.data.activeApplications === 0, "A submitted application stays counted for setup without being in preparation");
  const awardInput = { pipelineId: rid, amount: 12345.67, awardDate: day(-1), periodStart: day(-30), periodEnd: day(365), notes: "Actual amount entered manually." };
  status(await a.request("/awards", { method: "POST", body: { ...awardInput, amount: 0 } }), 400, "Zero actual award rejected");
  const award = await a.request("/awards", { method: "POST", body: awardInput });
  status(award, 201, "Record actual award"); const aid = award.data.id;
  ok(award.data.amount === 12345.67 && award.data.amount !== grant.data.fundingMax, "Actual award is never the advertised maximum");
  const awardedDashboard = await a.request("/dashboard");
  ok(awardedDashboard.data.applicationCount === 1 && awardedDashboard.data.activeApplications === 0, "An awarded application stays counted for setup");
  status(await a.request(`/awards/${aid}`, { method: "PATCH", body: { periodStart: null } }), 400, "Required award period start cannot be cleared");
  status(await a.request(`/awards/${aid}`, { method: "PATCH", body: { periodEnd: null } }), 400, "Required award period end cannot be cleared");
  status(await a.request(`/awards/${aid}`, { method: "PATCH", body: { periodEnd: day(-60) } }), 400, "Partial period edits validate against the saved start");
  const updatedPeriod = await a.request(`/awards/${aid}`, { method: "PATCH", body: { periodStart: day(-20), periodEnd: day(300) } });
  ok(updatedPeriod.status === 200 && updatedPeriod.data.periodStart === day(-20) && updatedPeriod.data.periodEnd === day(300), "Valid award-period edits persist");
  status(await a.request(`/awards/${aid}`, { method: "PATCH", body: { periodStart: awardInput.periodStart, periodEnd: awardInput.periodEnd } }), 200, "Restore the original valid award period");
  const expenseInput = { description: "Verified design invoice", amount: 100.25, date: day(0) };
  const expense = await a.request(`/awards/${aid}/expenses`, { method: "POST", body: expenseInput });
  status(expense, 201, "Add expense"); const eid = expense.data.id;
  status(await a.request(`/expenses/${eid}`, { method: "PUT", body: { ...expenseInput, amount: 125.5 } }), 200, "Edit expense");
  const reportInput = { title: "Quarterly report", dueDate: day(30), deliverable: "Cost and activity summary", completedDate: null };
  const milestone = await a.request(`/awards/${aid}/milestones`, { method: "POST", body: reportInput });
  status(milestone, 201, "Add milestone"); const mid = milestone.data.id;
  status(await a.request(`/milestones/${mid}`, { method: "PUT", body: { ...reportInput, completedDate: day(0) } }), 200, "Complete milestone");
  const actualAward = await a.request(`/awards/${aid}`);
  ok(actualAward.data.spent === 125.5 && actualAward.data.remaining === 12220.17, "Cent-accurate actual award accounting");
  status(await a.request(`/pipeline/${rid}`, { method: "DELETE" }), 409, "Award prevents implicit financial-record deletion");
  status(await b.request(`/awards/${aid}`, { method: "DELETE" }), 403, "Member cannot delete award");
  status(await a.request(`/awards/${aid}`, { method: "PATCH", body: { completedDate: day(0) } }), 200, "Record award completion");
  ok((await a.request(`/pipeline/${rid}`)).data.stage === "Closed", "Completed award closes the pipeline");
  const dash = await a.request("/dashboard");
  ok(dash.data.awardedFunding === 12345.67 && dash.data.projectCount === 1 && !dash.data.isDemo, "Dashboard reports actual tenant totals");
  ok(dash.data.applicationCount === 1 && dash.data.activeApplications === 0, "Closing an award does not undo the application setup step");

  const fileBody = "Private municipal verification document. Not real municipal data.";
  const upload = await a.request(`/applications/${applicationId}/documents/upload`, { method: "POST", body: { name: "verification.txt", size: Buffer.byteLength(fileBody), contentType: "text/plain" } });
  status(upload, 201, "Request authorized private upload"); const did = upload.data.id;
  const preflight = await fetch(upload.data.uploadURL, { method: "OPTIONS", headers: { Origin: base, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" } });
  ok([base, "*"].includes(preflight.headers.get("access-control-allow-origin") || ""), "Storage permits browser upload preflight");
  const put = await fetch(upload.data.uploadURL, { method: "PUT", headers: { "Content-Type": "text/plain" }, body: fileBody });
  ok(put.ok, "Signed upload stores bytes");
  status(await a.request(`/documents/${did}/complete`, { method: "POST" }), 200, "Validated upload finalized");
  const downloaded = await b.request(`/documents/${did}/download`);
  status(downloaded, 200, "Authorized teammate downloads private file"); ok(downloaded.data === fileBody && downloaded.headers.get("content-disposition")?.includes("attachment"), "Private file downloaded as attachment");
  const rawUrl = new URL(upload.data.uploadURL); rawUrl.search = "";
  ok(!(await fetch(rawUrl, { method: "GET" })).ok, "Raw object is not publicly readable");
  await fetch(upload.data.uploadURL, { method: "PUT", headers: { "Content-Type": "text/plain" }, body: "Attempt to replace finalized bytes" });
  ok((await a.request(`/documents/${did}/download`)).data === fileBody, "Reusing PUT URL cannot alter finalized document");
  status(await a.request(`/applications/${applicationId}/documents/upload`, { method: "POST", body: { name: "unsafe.html", size: 20, contentType: "text/html" } }), 400, "Active HTML upload rejected");

  const org2 = await a.request("/municipalities", { method: "POST", body: municipalInput("Verification municipality B") });
  status(org2, 201, "Create second real tenant"); orgIds.push(org2.data.id);
  await a.request("/workspace");
  const staleTab = new PreviewBrowser();
  staleTab.cookies = new Map(a.cookies); staleTab.workspaceId = org.data.id;
  const oldTabProject = await staleTab.request("/projects", { method: "POST", body: { ...projectInput, title: "Original-tab verification" } });
  status(oldTabProject, 201, "Original tab can intentionally write to its displayed municipality despite the shared selection cookie");
  ok((await a.request("/projects")).data.length === 0, "Original-tab write did not land in the newly selected municipality");
  status(await staleTab.request(`/projects/${oldTabProject.data.id}`, { method: "DELETE" }), 200, "Original-tab verification cleaned up");
  status(await b.request("/projects", { method: "POST", body: projectInput, workspaceId: org2.data.id }), 403, "A forged selector cannot grant membership");
  status(await b.request("/workspace/switch", { method: "POST", body: { municipalityId: org2.data.id } }), 404, "Cannot switch into non-member tenant");
  const reads = [`/projects/${pid}`, `/projects/${pid}/matches`, `/grants/${gid}`, `/pipeline/${rid}`, `/applications/${applicationId}`, `/applications/${applicationId}/export`, `/awards/${aid}`, `/documents/${did}/download`];
  for (const path of reads) status(await a.request(path), 404, "Cross-tenant read blocked");
  const mutations: [string, string, unknown][] = [
    [`/projects/${pid}`, "PUT", projectInput], [`/grants/${gid}`, "PUT", grantInput],
    [`/pipeline/${rid}`, "PATCH", { owner: "Intruder" }], [`/applications/${applicationId}`, "PATCH", { sections, revision: edited.data.revision }],
    [`/awards/${aid}`, "PATCH", { notes: "Intruder" }], [`/expenses/${eid}`, "PUT", expenseInput],
    [`/milestones/${mid}`, "PUT", reportInput], [`/tasks/${tid}`, "PUT", taskInput],
    ["/applications", "POST", { pipelineId: rid }], ["/awards", "POST", awardInput],
    ["/tasks", "POST", taskInput], ["/pipeline", "POST", { opportunityId: gid }],
    [`/awards/${aid}/expenses`, "POST", expenseInput], [`/awards/${aid}/milestones`, "POST", reportInput],
    [`/applications/${applicationId}/draft`, "POST", { sectionId: "summary" }],
    [`/applications/${applicationId}/documents/upload`, "POST", { name: "test.txt", size: 1, contentType: "text/plain" }],
    [`/documents/${did}/complete`, "POST", undefined],
  ];
  for (const [path, method, body] of mutations) status(await a.request(path, { method, body }), 404, "Cross-tenant mutation or association blocked");
  for (const path of [`/projects/${pid}`, `/grants/${gid}`, `/pipeline/${rid}`, `/awards/${aid}`, `/expenses/${eid}`, `/milestones/${mid}`, `/tasks/${tid}`, `/documents/${did}`]) status(await a.request(path, { method: "DELETE" }), 404, "Cross-tenant deletion blocked");
  const isolatedDashboard = await a.request("/dashboard");
  ok(isolatedDashboard.data.savedGrants === 0 && isolatedDashboard.data.applicationCount === 0 && (await a.request("/applications")).data.length === 0 && (await a.request("/awards")).data.length === 0 && (await a.request("/tasks")).data.length === 0, "Collection responses and application setup counts exclude another tenant");
  status(await a.request("/workspace/switch", { method: "POST", body: { municipalityId: org.data.id } }), 200, "Switch back to authorized municipality");

  const [dbProject] = await db.select().from(projects).where(eq(projects.id, pid));
  const [dbOrg] = await db.select().from(municipalities).where(eq(municipalities.id, org.data.id));
  const [dbGrant] = await db.select().from(localGrants).where(eq(localGrants.id, gid));
  const match = assessMatch(dbProject, dbOrg, dbGrant.data);
  ok(match.score <= 75 && match.unknowns.length > 0 && match.disclaimer.includes("not confirmed eligibility"), "Matching never confirms eligibility");
  ok(assessMatch(dbProject, dbOrg, { ...dbGrant.data, states: ["CA"] }).score === 0, "Known geographic conflict disqualifies");
  ok(assessMatch(dbProject, dbOrg, { ...dbGrant.data, deadline: day(-1) }).score === 0, "Expired opportunity disqualifies");
  ok(assessMatch(dbProject, dbOrg, { ...dbGrant.data, requiresMatch: true, matchPercent: 50 }).score === 0, "Insufficient stated match is flagged");
  const unknownMatch = assessMatch(dbProject, dbOrg, { ...dbGrant.data, states: [], requiresMatch: true, matchPercent: null, eligibleApplicantTypes: [] });
  ok(unknownMatch.unknowns.some((u) => u.includes("percentage/basis")) && unknownMatch.unknowns.some((u) => u.includes("eligibility")), "Unknowns are not invented");

  if (process.argv.includes("--ai")) {
    const draft = await a.request(`/applications/${applicationId}/draft`, { method: "POST", body: { sectionId: "need" } });
    status(draft, 200, "Configured AI generates a validated suggestion");
    ok(draft.data.reviewRequired && draft.data.content.length > 20 && draft.data.missingInfo.length > 0 && draft.data.sources[0] === grantInput.sourceUrl, "AI draft has review flag, missing facts and supplied source");
    ok((await a.request(`/applications/${applicationId}`)).data.sections[1].content === "", "AI suggestion never automatically replaces the saved draft");
  }
  const history = await a.request(`/pipeline/${rid}`);
  ok(history.data.history.some((e: any) => e.action.includes("Changed stage")) && (await a.request("/activity")).data.some((e: any) => e.action.includes("manual expense")), "Workflow and expense changes are audited");
  status(await a.request(`/documents/${did}`, { method: "DELETE" }), 200, "Private file deletion revokes access");
  status(await b.request(`/documents/${did}/download`), 404, "Deleted file cannot be downloaded");
  status(await a.request(`/expenses/${eid}`, { method: "DELETE" }), 200, "Delete expense");
  status(await a.request(`/milestones/${mid}`, { method: "DELETE" }), 200, "Delete milestone");
  status(await a.request(`/tasks/${tid}`, { method: "DELETE" }), 200, "Delete task");
  status(await a.request(`/awards/${aid}`, { method: "DELETE" }), 200, "Delete award");
  status(await a.request(`/pipeline/${rid}`, { method: "DELETE" }), 200, "Delete saved record with drafts");
  status(await a.request(`/applications/${applicationId}`), 404, "Associated application removed");
  ok((await a.request("/dashboard")).data.applicationCount === 0, "Removing the application also clears its setup count");
  status(await a.request(`/grants/${gid}`, { method: "DELETE" }), 200, "Delete unlinked manual grant");
  status(await a.request(`/projects/${pid}`, { method: "DELETE" }), 200, "Delete unlinked project");
  status(await a.request(`/members/${member.userId}`, { method: "DELETE" }), 200, "Admin removes team member");
  status(await b.request("/workspace"), 403, "Revoked membership cannot silently fall back to another municipality");
  b.workspaceId = null;
  ok((await b.request("/workspace")).data.needsOnboarding, "Revoked member can explicitly return to onboarding");
  console.log(`PASS: ${checks} full-workflow checks (roles, tenant boundaries, private storage, accounting, matching${process.argv.includes("--ai") ? ", live AI drafting" : ""}, create/edit/delete).`);
} finally {
  if (orgIds.length) {
    await db.transaction(async (tx) => {
      const leftovers = await tx.select().from(documents).where(inArray(documents.organizationId, orgIds));
      for (const file of leftovers) await queueObjectDeletion(tx, file.objectPath, file.ready ? 0 : 20 * 60000);
      await tx.delete(awards).where(inArray(awards.organizationId, orgIds));
      await tx.delete(municipalities).where(inArray(municipalities.id, orgIds));
    });
  }
  if (sessions.length) await db.delete(sessionsTable).where(inArray(sessionsTable.sid, sessions));
  if (users.length) await db.delete(usersTable).where(inArray(usersTable.id, users));
  await processObjectDeletions();
  await pool.end();
}
