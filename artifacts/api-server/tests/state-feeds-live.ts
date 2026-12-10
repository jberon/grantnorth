/** Live contract check: a provider outage FAILS visibly; no recorded-data fallback. */
import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { GetGrantResponse } from "@workspace/api-zod";
import { CALIFORNIA_FEED, californiaRecordSchema, fetchCaliforniaFeed, normalizeCalifornia } from "../src/lib/state-feeds/california";

try {
  const retrievedAt = new Date().toISOString();
  const items = await fetchCaliforniaFeed(retrievedAt);
  assert.ok(items.length > 0, "The official feed must return actual grant notices");
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  items.forEach((item) => {
    GetGrantResponse.parse(item);
    assert.equal(item.source, "state_feed");
    assert.equal(item.savedId, null);
    assert.equal(item.isDemo, false);
    assert.equal(item.lastCheckedAt, retrievedAt);
    assert.deepEqual(item.states, ["CA"]);
    assert.equal(item.provenance?.sourceId, CALIFORNIA_FEED.id);
  });
  // Independently re-read one real source row to prove ID, agency, source link,
  // eligibility and per-award fields weren't taken from test fixtures.
  const sample = items.find((item) => item.status === "Open") ?? items[0];
  const url = new URL(CALIFORNIA_FEED.feedUrl);
  url.searchParams.set("filters", JSON.stringify({ PortalID: Number(sample.provenance!.recordId) }));
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  assert.ok(response.ok);
  const raw = await response.json();
  assert.equal(raw.success, true);
  assert.equal(raw.result.records.length, 1);
  const official = californiaRecordSchema.parse(raw.result.records[0]);
  assert.deepEqual(normalizeCalifornia(official, retrievedAt), sample);
  console.log(`PASS: ${items.length} actual California grant/combined notices retrieved and validated across all API pages. Independently checked ${sample.sourceUrl}. Source: ${CALIFORNIA_FEED.catalogUrl}`);
} finally { await pool.end(); }
