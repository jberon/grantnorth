import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pool, type GrantFeedCacheRow } from "@workspace/db";
import { CALIFORNIA_FEED, californiaRecordSchema, fetchCaliforniaFeed, normalizeCalifornia, perAwardRange } from "../src/lib/state-feeds/california";
import { createFeedCache, MAX_STALE_MS, RETRY_MS, type FeedProvider } from "../src/lib/state-feeds/cache";

const fixture = JSON.parse(await readFile(new URL("./fixtures/california-grants.json", import.meta.url), "utf8"));
const records = fixture.records.map((record: unknown) => californiaRecordSchema.parse(record));
const retrievedAt = "2026-10-09T12:00:00.000Z";
const municipal = normalizeCalifornia(records[0], retrievedAt)!;
const page = (items: unknown[], total = items.length) => Response.json({ success: true, result: { total, records: items } });

try {
  assert.equal(municipal.id, "statefeed-ca-192603");
  assert.equal(municipal.agency, records[0].AgencyDept);
  assert.equal(municipal.sourceUrl, "https://www.grants.ca.gov/?p=192603");
  assert.equal(municipal.provenance?.feedUrl, fixture.source);
  assert.equal(municipal.provenance?.recordId, "192603");
  assert.equal(municipal.updatedAt, "2026-10-06");
  assert.equal(municipal.deadline, "2026-12-01");
  assert.equal(municipal.lastCheckedAt, retrievedAt);
  assert.equal(municipal.fundingMax, null, "A $15m program total must not become a per-award maximum");
  assert.equal(municipal.fundingMin, null);
  assert.equal(municipal.requiresMatch, false);
  assert.equal(municipal.savedId, null);
  assert.match(municipal.warning!, /eligibility is not confirmed/);
  assert.match(municipal.eligibility!, /California city/);
  const restricted = normalizeCalifornia(records[1], retrievedAt)!;
  assert.equal(restricted.fundingMin, 850000);
  assert.equal(restricted.fundingMax, 1250000);
  assert.match(restricted.eligibility!, /No applications from organizations outside/);
  assert.match(restricted.description, /Funding origin \(source text\): Federal/);
  assert.match(normalizeCalifornia(records[2], retrievedAt)!.warning!, /grants and loans/);
  assert.equal(normalizeCalifornia(records[3], retrievedAt), null, "Do not call a loan-only notice a grant");
  const unknowns = normalizeCalifornia({
    ...records[0], Status: "new-upstream-status", ApplicationDeadline: "Ongoing",
    ApplicantType: null, ApplicantTypeNotes: null, Geography: null, MatchingFunds: null, EstAmounts: null,
  }, retrievedAt)!;
  assert.equal(unknowns.deadline, null);
  assert.equal(unknowns.status, "Unknown");
  assert.equal(unknowns.eligibility, null);
  assert.deepEqual(unknowns.eligibleApplicantTypes, []);
  assert.equal(unknowns.requiresMatch, null);
  assert.equal(unknowns.matchPercent, null);
  const matching = normalizeCalifornia({ ...records[0], MatchingFunds: "25%" }, retrievedAt)!;
  assert.equal(matching.requiresMatch, true);
  assert.equal(matching.matchPercent, null, "Do not invent the percentage's calculation basis");
  assert.match(matching.description, /25%/);
  assert.deepEqual(perAwardRange("$5,000.00"), { fundingMin: 5000, fundingMax: 5000 });
  assert.deepEqual(perAwardRange("Between $9,000.00 and $1,000.00"), { fundingMin: null, fundingMax: null });
  assert.equal(normalizeCalifornia({ ...records[0], ApplicationDeadline: "2026-02-30 23:59:00" }, retrievedAt)!.deadline, null);
  assert.ok(!normalizeCalifornia({ ...records[0], Title: "<script>alert(1)</script>Municipal &amp; Water" }, retrievedAt)!.title.includes("<script>"));

  const offsets: number[] = [];
  const paginated = await fetchCaliforniaFeed(retrievedAt, async (input) => {
    const offset = Number(new URL(String(input)).searchParams.get("offset"));
    offsets.push(offset);
    return page([records[offset]], records.length);
  });
  assert.deepEqual(offsets, [0, 1, 2, 3]);
  assert.equal(paginated.length, 3, "Filter loan-only notices after complete retrieval");
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => page([records[0]], 2)), /repeated/);
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => page([], 2)), /before the reported total/);
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => page(records, 1)), /more records/);
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async (input) =>
    page([records[Number(new URL(String(input)).searchParams.get("offset"))]], Number(new URL(String(input)).searchParams.get("offset")) ? 3 : 4)), /changed during pagination/);
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => Response.json({ success: false })));
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => page([{ PortalID: 1 }], 1)));
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => new Response("<html>Captcha, not a feed</html>")));
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => new Response("Unavailable", { status: 503 })), /HTTP 503/);
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => new Response("x".repeat(8_000_001))), /size limit/);
  await assert.rejects(fetchCaliforniaFeed(retrievedAt, async () => { throw new DOMException("Timed out", "TimeoutError"); }), /Timed out/);

  let now = new Date(retrievedAt), stored: GrantFeedCacheRow | undefined, loads = 0, failing = false;
  const store = { read: async () => structuredClone(stored), write: async (row: GrantFeedCacheRow) => { stored = structuredClone(row); } };
  const provider: FeedProvider = { definition: CALIFORNIA_FEED, idPrefix: "statefeed-ca-", load: async () => {
    loads++;
    if (failing) throw new Error("Test-only simulated upstream outage");
    return [municipal];
  } };
  const cache = createFeedCache(store, () => now);
  assert.equal((await cache.status(provider)).status, "not_checked");
  const simultaneous = await Promise.all([cache.get(provider), cache.get(provider)]);
  assert.equal(loads, 1, "Concurrent requests must share a single refresh");
  assert.equal(simultaneous[0].source.status, "live");
  assert.equal((await cache.get(provider)).source.status, "cached");
  assert.equal(loads, 1);
  failing = true;
  now = new Date(now.getTime() + 61 * 60000);
  const stale = await cache.get(provider);
  assert.equal(stale.source.status, "stale");
  assert.equal(stale.source.lastSuccessfulRetrieval, retrievedAt);
  assert.equal(stale.source.lastAttemptedRetrieval, now.toISOString());
  assert.equal(stale.items[0].lastCheckedAt, retrievedAt);
  assert.match(stale.items[0].warning!, /retrieval failed/);
  await cache.get(provider);
  assert.equal(loads, 2, "Failure cooldown must prevent repeated upstream requests");
  now = new Date(Date.parse(retrievedAt) + MAX_STALE_MS);
  const expired = await cache.get(provider);
  assert.equal(expired.source.status, "unavailable");
  assert.deepEqual(expired.items, []);
  assert.equal(expired.source.lastSuccessfulRetrieval, retrievedAt, "Keep history after stale data expires");
  now = new Date(now.getTime() + RETRY_MS + 1);
  failing = false;
  const recovered = await cache.get(provider);
  assert.equal(recovered.source.status, "live");
  assert.equal(recovered.source.lastSuccessfulRetrieval, now.toISOString());
  assert.equal(recovered.source.warning, null);
  assert.ok(!recovered.items[0].warning!.includes("retrieval failed"));
  stored = undefined;
  failing = true;
  const coldOutage = await cache.get(provider);
  assert.equal(coldOutage.source.status, "unavailable");
  assert.equal(coldOutage.source.lastSuccessfulRetrieval, null);
  assert.deepEqual(coldOutage.items, [], "An unavailable feed must never substitute test fixtures");
  const invalidProvider = { ...provider, load: async () => [{ ...municipal, savedId: "tenant-owned-id" }] };
  const isolatedCache = createFeedCache({ read: async () => undefined, write: async () => undefined }, () => now);
  assert.equal((await isolatedCache.get(invalidProvider)).source.status, "unavailable", "A public cache must reject tenant-owned saved IDs");
  console.log("PASS: real-record mappings, unknowns, funding semantics, complete pagination, malformed/failed feeds, shared retrieval, cached/stale/unavailable/recovery states, retrieval history, and public-cache isolation.");
} finally { await pool.end(); }
