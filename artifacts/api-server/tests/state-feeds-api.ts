/** Development-only authorization tests. OIDC sign-in is verified separately in the browser. */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { db, pool, usersTable, sessionsTable, municipalities } from "@workspace/db";
import { PreviewBrowser } from "../../../scripts/test-http.mjs";

if (!process.env.REPLIT_DEV_DOMAIN?.endsWith(".replit.dev") || process.env.NODE_ENV === "production") throw new Error("Development preview only.");
const orgIds: string[] = [], userIds: string[] = [], sessionIds: string[] = [];
async function fixture() {
  const id = `state-feed-verify-${randomUUID()}`, sid = randomBytes(32).toString("hex");
  userIds.push(id); sessionIds.push(sid);
  await db.insert(usersTable).values({ id, firstName: "Feed verification" });
  await db.insert(sessionsTable).values({ sid, expire: new Date(Date.now() + 3600000),
    sess: { user: { id, email: null, firstName: "Feed verification", lastName: null, profileImageUrl: null },
      access_token: "development-fixture-not-a-provider-token", expires_at: Math.floor(Date.now() / 1000) + 3600 } });
  const browser = new PreviewBrowser();
  browser.cookies.set("sid", sid);
  assert.equal((await browser.request("/workspace")).status, 200);
  return browser;
}
async function createOrg(browser: PreviewBrowser, state: string) {
  const result = await browser.request("/municipalities", { method: "POST", body: {
    name: `Feed verification ${randomUUID()}`, state, priorities: [],
    county: "", population: 0, contactName: "", contactEmail: "", contactPhone: "",
    address: "", website: "", applicationInfo: "", uei: "",
  } });
  assert.equal(result.status, 201, JSON.stringify(result.data));
  orgIds.push(result.data.id);
  return result.data.id as string;
}
try {
  assert.equal((await new PreviewBrowser().request("/grants/sources")).status, 401);
  const owner = await fixture();
  const a = await createOrg(owner, "CA");
  const sources = await owner.request("/grants/sources");
  assert.equal(sources.status, 200);
  assert.deepEqual(sources.data.map((source: { state: string }) => source.state), ["CA"]);
  const found = await owner.request("/grants?source=state_feed&pageSize=1&status=all");
  assert.equal(found.status, 200);
  assert.ok(["live", "cached"].includes(found.data.cacheStatus), "This check needs the real official source, not fixtures or stale data");
  assert.ok(found.data.total > 1);
  assert.equal(found.data.items[0].savedId, null);
  const opportunity = found.data.items[0], id = opportunity.id;
  const next = await owner.request("/grants?source=state_feed&page=2&pageSize=1&status=all");
  assert.equal(next.status, 200);
  assert.notEqual(next.data.items[0].id, id);
  assert.equal(found.data.lastUpdated, found.data.sources[0].lastSuccessfulRetrieval);
  assert.equal(found.data.items[0].source, "state_feed");
  assert.ok(found.data.sources[0].feedUrl.startsWith("https://publish.data.ca.gov/"));
  const savedA = await owner.request("/pipeline", { method: "POST", body: { opportunityId: id } });
  assert.equal(savedA.status, 201);
  assert.equal((await owner.request(`/grants/${id}`)).data.savedId, savedA.data.id);
  const again = await owner.request("/pipeline", { method: "POST", body: { opportunityId: id } });
  assert.ok([200, 201].includes(again.status));
  assert.equal(again.data.id, savedA.data.id);
  const b = await createOrg(owner, "NC");
  const unsupported = await owner.request("/grants?source=state_feed");
  assert.equal(unsupported.status, 200);
  assert.equal(unsupported.data.cacheStatus, "unsupported", "Default geography must use the selected municipality");
  assert.equal(unsupported.data.lastUpdated, null);
  assert.deepEqual(unsupported.data.items, []);
  const detailB = await owner.request(`/grants/${id}`);
  assert.equal(detailB.status, 200);
  assert.equal(detailB.data.savedId, null, "Shared official source must not expose another municipality's saved record");
  assert.equal((await owner.request(`/pipeline/${savedA.data.id}`)).status, 404);
  const savedB = await owner.request("/pipeline", { method: "POST", body: { opportunityId: id } });
  assert.equal(savedB.status, 201);
  assert.notEqual(savedB.data.id, savedA.data.id);
  const ownA = await owner.request(`/grants/${id}`, { workspaceId: a });
  assert.equal(ownA.data.savedId, savedA.data.id, "Explicit selector must win over the last-created workspace");
  assert.equal((await owner.request("/grants?source=state_feed&state=ZZ")).status, 400);
  assert.equal((await owner.request("/pipeline", { method: "POST", body: { opportunityId: id }, workspaceId: null })).status, 428);
  assert.equal((await owner.request(`/grants/${id}`, { method: "DELETE" })).status, 400);
  const manual = { title: "Verification only — not an actual grant", agency: "Test fixture", state: "NC", category: "Water", description: "Isolated manual-entry regression test; automatically deleted.", status: "Unknown" };
  assert.equal((await owner.request(`/grants/${id}`, { method: "PUT", body: manual })).status, 400);
  const entered = await owner.request("/grants", { method: "POST", body: manual });
  assert.equal(entered.status, 201);
  assert.equal(entered.data.provenance.method, "manual");
  const imported = await owner.request("/grants/import", { method: "POST", body: { csv: "title,agency,state,category,description\nVerification CSV only,Test fixture,NC,Water,Not a real grant; isolated regression fixture\n" } });
  assert.equal(imported.status, 200);
  assert.equal(imported.data.imported, 1);
  const local = await owner.request("/grants?source=state&status=all");
  assert.equal(local.status, 200);
  assert.equal(local.data.total, 2);
  assert.ok(local.data.items.some((item: { provenance?: { method: string } }) => item.provenance?.method === "csv"));
  assert.ok(local.data.items.every((item: { source: string }) => item.source === "state"));
  assert.equal((await owner.request(`/grants/${entered.data.id}`, { workspaceId: a })).status, 404);
  const outsider = await fixture();
  await createOrg(outsider, "CA");
  assert.equal((await outsider.request("/grants/sources", { workspaceId: b })).status, 403);
  assert.equal((await outsider.request(`/pipeline/${savedB.data.id}`)).status, 404);
  assert.equal((await outsider.request(`/grants/${id}`)).data.savedId, null);
  assert.equal((await owner.request(`/grants/${entered.data.id}`, { method: "DELETE" })).status, 200);
  console.log("PASS: authenticated real-feed discovery/detail/pagination, source health, unsupported states, tenant-scoped/idempotent saves, selector enforcement, read-only official records, manual/CSV provenance, and cross-tenant isolation.");
} finally {
  if (orgIds.length) await db.delete(municipalities).where(inArray(municipalities.id, orgIds));
  if (sessionIds.length) await db.delete(sessionsTable).where(inArray(sessionsTable.sid, sessionIds));
  if (userIds.length) await db.delete(usersTable).where(inArray(usersTable.id, userIds));
  await pool.end();
}
