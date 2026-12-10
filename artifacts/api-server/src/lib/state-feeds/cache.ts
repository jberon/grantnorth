import { z } from "zod";
import { GetGrantResponse, ListGrantSourcesResponseItem } from "@workspace/api-zod";
import type { GrantFeedCacheRow, OpportunitySnapshot } from "@workspace/db";
import { logger } from "../logger";
import { opportunityStatus } from "../grants-gov";

export type FeedStatus = z.infer<typeof ListGrantSourcesResponseItem>;
type FeedDefinition = Omit<FeedStatus, "status" | "lastSuccessfulRetrieval" | "lastAttemptedRetrieval" | "nextCheckAt" | "warning">;
export type FeedProvider = {
  definition: FeedDefinition;
  idPrefix: string;
  load: (retrievedAt: string) => Promise<OpportunitySnapshot[]>;
};
export type FeedStore = {
  read: (id: string) => Promise<GrantFeedCacheRow | undefined>;
  write: (row: GrantFeedCacheRow) => Promise<void>;
};
export type FeedResult = { items: OpportunitySnapshot[]; source: FeedStatus };
export const MAX_STALE_MS = 24 * 60 * 60000;
export const RETRY_MS = 5 * 60000;
const snapshots = z.array(GetGrantResponse);

function validData(provider: FeedProvider, row?: GrantFeedCacheRow): OpportunitySnapshot[] | null {
  if (!row?.fetchedAt || !row.data) return null;
  const parsed = snapshots.safeParse(row.data);
  if (!parsed.success || parsed.data.some((item) =>
    item.source !== "state_feed" || item.isDemo || item.savedId !== null ||
    item.provenance?.sourceId !== provider.definition.id || !item.id.startsWith(provider.idPrefix))) return null;
  return parsed.data;
}

export function feedResult(provider: FeedProvider, row: GrantFeedCacheRow | undefined, now: Date, live = false): FeedResult {
  const data = validData(provider, row);
  const age = row?.fetchedAt ? now.getTime() - row.fetchedAt.getTime() : Infinity;
  const usable = data !== null && age >= 0 && age < MAX_STALE_MS;
  const stale = !!row?.error || age >= provider.definition.refreshIntervalMinutes * 60000;
  const status: FeedStatus["status"] = !row ? "not_checked" : !usable ? "unavailable" : stale ? "stale" : live ? "live" : "cached";
  const warning = status === "unavailable"
    ? `${provider.definition.name} has no usable recent results. ${row?.error ? "The last retrieval failed. " : ""}No example or manual records have been substituted. Use the official source or your workspace records.`
    : status === "stale"
      ? `${row?.error ? "The last official-feed retrieval failed." : "The cached feed is due for a refresh."} Showing previously retrieved results, not a live update. Verify deadlines and amendments on the official notice.`
      : null;
  const source: FeedStatus = {
    ...provider.definition, status,
    lastSuccessfulRetrieval: row?.fetchedAt?.toISOString() ?? null,
    lastAttemptedRetrieval: row?.attemptedAt.toISOString() ?? null,
    nextCheckAt: row?.nextCheckAt.toISOString() ?? null,
    warning,
  };
  return {
    source,
    items: usable ? data.map((item) => ({
      ...item, status: opportunityStatus(item),
      warning: [warning, item.warning].filter(Boolean).join(" ") || null,
    })) : [],
  };
}

/** Dependency injection keeps outage tests isolated from the real provider cache. */
export function createFeedCache(store: FeedStore, clock: () => Date = () => new Date()) {
  const inFlight = new Map<string, Promise<FeedResult>>();
  async function refresh(provider: FeedProvider): Promise<FeedResult> {
    const id = provider.definition.id;
    const row = await store.read(id);
    const attemptedAt = clock();
    if (row && row.nextCheckAt > attemptedAt && (row.error || validData(provider, row) !== null)) {
      return feedResult(provider, row, attemptedAt);
    }
    let data: OpportunitySnapshot[];
    try {
      data = snapshots.parse(await provider.load(attemptedAt.toISOString()));
      if (data.some((item) => item.source !== "state_feed" || item.isDemo || item.savedId !== null ||
        item.provenance?.sourceId !== id || !item.id.startsWith(provider.idPrefix))) {
        throw new Error("Provider returned an invalid public-feed record");
      }
    } catch (error) {
      logger.warn({ sourceId: id, errorName: error instanceof Error ? error.name : "UnknownError" }, "State grant feed retrieval failed");
      const failed: GrantFeedCacheRow = {
        sourceId: id, data: row?.data ?? null, fetchedAt: row?.fetchedAt ?? null,
        attemptedAt, nextCheckAt: new Date(clock().getTime() + RETRY_MS),
        error: "The official source could not be retrieved and validated.",
      };
      await store.write(failed);
      return feedResult(provider, failed, clock());
    }
    const fetchedAt = clock();
    const successful: GrantFeedCacheRow = {
      sourceId: id, data: data.map((item) => ({ ...item, lastCheckedAt: fetchedAt.toISOString() })),
      fetchedAt, attemptedAt, nextCheckAt: new Date(fetchedAt.getTime() + provider.definition.refreshIntervalMinutes * 60000),
      error: null,
    };
    // A database failure is not mislabeled as an upstream provider outage.
    await store.write(successful);
    return feedResult(provider, successful, fetchedAt, true);
  }
  return {
    async get(provider: FeedProvider): Promise<FeedResult> {
      const id = provider.definition.id, pending = inFlight.get(id);
      if (pending) return pending;
      const work = refresh(provider);
      inFlight.set(id, work);
      try { return await work; } finally { inFlight.delete(id); }
    },
    async status(provider: FeedProvider): Promise<FeedStatus> {
      return feedResult(provider, await store.read(provider.definition.id), clock()).source;
    },
  };
}
