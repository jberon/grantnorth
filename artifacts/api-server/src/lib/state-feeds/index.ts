import { eq } from "drizzle-orm";
import { db, grantFeedCache, type OpportunitySnapshot } from "@workspace/db";
import { fail } from "../errors";
import { CALIFORNIA_FEED, fetchCaliforniaFeed } from "./california";
import { createFeedCache, type FeedProvider, type FeedStatus } from "./cache";

const providers: FeedProvider[] = [{
  definition: CALIFORNIA_FEED, idPrefix: "statefeed-ca-", load: fetchCaliforniaFeed,
}];
const cache = createFeedCache({
  async read(id) {
    const [row] = await db.select().from(grantFeedCache).where(eq(grantFeedCache.sourceId, id));
    return row;
  },
  async write(row) {
    await db.insert(grantFeedCache).values(row).onConflictDoUpdate({ target: grantFeedCache.sourceId, set: row });
  },
});

export async function listStateFeedSources(): Promise<FeedStatus[]> {
  return Promise.all(providers.map((provider) => cache.status(provider)));
}

export async function searchStateFeeds(state: string, q = "", status = "posted", page = 1, pageSize = 12) {
  const selected = providers.filter((provider) => provider.definition.state === state);
  if (!selected.length) return {
    items: [], total: 0, page, pageSize, lastUpdated: null, cacheStatus: "unsupported" as const, sources: [],
    warning: `No automatic state-agency feed is connected for ${state}. Initial coverage is California Grants Portal only, not all states or every agency. Add or import records from official sources for unsupported programs.`,
  };
  const results = await Promise.all(selected.map((provider) => cache.get(provider)));
  const sources = results.map((result) => result.source);
  const cacheStatus = sources.every((source) => source.status === "unavailable") ? "unavailable"
    : sources.some((source) => ["stale", "unavailable"].includes(source.status)) ? "stale"
      : sources.every((source) => source.status === "live") ? "live" : "cached";
  const statusMap: Record<string, OpportunitySnapshot["status"]> = { posted: "Open", forecasted: "Forecasted", closed: "Closed", archived: "Archived", unknown: "Unknown" };
  const term = q.trim().toLowerCase();
  const items = results.flatMap((result) => result.items).filter((item) =>
    (status === "all" || item.status === statusMap[status]) &&
    (!term || `${item.title} ${item.agency} ${item.description} ${item.category} ${item.eligibility ?? ""}`.toLowerCase().includes(term)))
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  const retrieved = sources.map((source) => source.lastSuccessfulRetrieval).filter((value): value is string => !!value).sort();
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length,
    page, pageSize, lastUpdated: retrieved[0] ?? null, cacheStatus, sources,
    warning: sources.map((source) => source.warning).filter(Boolean).join(" ") || null,
  };
}

export async function fetchStateFeedOpportunity(id: string): Promise<OpportunitySnapshot> {
  const provider = providers.find((candidate) => id.startsWith(candidate.idPrefix) && /^\d+$/.test(id.slice(candidate.idPrefix.length)));
  if (!provider) fail(404, "Official state-feed opportunity not found.");
  const result = await cache.get(provider);
  if (result.source.status === "unavailable") fail(503, result.source.warning ?? "The official state feed is unavailable.");
  const item = result.items.find((candidate) => candidate.id === id);
  if (!item) fail(404, "This opportunity is no longer present in the retrieved official feed. Previously saved pipeline snapshots are retained.");
  return item;
}
