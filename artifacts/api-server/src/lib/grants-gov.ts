import { createHash } from "node:crypto";
import { z } from "zod";
import sanitizeHtml from "sanitize-html";
import { db, grantsCache, type OpportunitySnapshot } from "@workspace/db";
import { eq } from "drizzle-orm";
import { fail } from "./errors";
import { logger } from "./logger";

const API = "https://api.grants.gov/v1/api";
const publicEnvelope = z.object({ errorcode: z.number(), msg: z.string().optional(), data: z.unknown() });
const searchSchema = z.object({
  hitCount: z.number(), startRecord: z.number(),
  oppHits: z.array(z.object({
    id: z.union([z.string(), z.number()]), number: z.string(), title: z.string(),
    agencyName: z.string().optional(), agency: z.string().optional(), agencyCode: z.string().optional(),
    openDate: z.string().optional(), closeDate: z.string().optional(), oppStatus: z.string(),
  }).passthrough()),
}).passthrough();
const namedList = z.array(z.object({ id: z.union([z.string(), z.number()]).optional(), description: z.string() })).optional();
const synopsisSchema = z.object({
  synopsisDesc: z.string().optional(), forecastDesc: z.string().optional(), agencyName: z.string().optional(),
  awardCeiling: z.union([z.string(), z.number(), z.null()]).optional(), awardFloor: z.union([z.string(), z.number(), z.null()]).optional(),
  costSharing: z.boolean().nullable().optional(), applicantTypes: namedList, fundingActivityCategories: namedList,
  applicantEligibilityDesc: z.string().optional(), responseDateStr: z.string().optional(), responseDate: z.string().optional(),
  responseDateDesc: z.string().optional(), estimatedApplicationDueDate: z.string().optional(),
  postingDateStr: z.string().optional(), postingDate: z.string().optional(), lastUpdatedDate: z.string().optional(),
  archiveDateStr: z.string().optional(), archiveDate: z.string().optional(),
}).passthrough();
const detailSchema = z.object({
  id: z.number(), opportunityTitle: z.string(), opportunityNumber: z.string(),
  owningAgencyCode: z.string().optional(), docType: z.string().optional(), ost: z.unknown().optional(),
  synopsis: synopsisSchema.nullable().optional(), forecast: synopsisSchema.nullable().optional(),
  agencyDetails: z.object({ agencyName: z.string().optional() }).optional(),
}).passthrough();

export function plainText(html: string): string {
  const safe = sanitizeHtml(html.replace(/<\/(p|li|div|h[1-6])>/gi, "\n"), { allowedTags: [], allowedAttributes: {} });
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", sect: "§" };
  return safe.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, name: string) => {
    if (name[0] === "#") {
      const n = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return entities[name] ?? match;
  }).replace(/\n{3,}/g, "\n\n").trim();
}
export function today(timeZone = "America/New_York"): string { return new Date().toLocaleDateString("en-CA", { timeZone }); }
export function calendarDate(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let date: string | undefined;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const us = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const named = raw.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s+(\d{4})/);
  if (iso) date = `${iso[1]}-${iso[2]}-${iso[3]}`;
  else if (us) date = `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`;
  else if (named) {
    const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[1].toLowerCase()) + 1;
    if (month) date = `${named[3]}-${String(month).padStart(2, "0")}-${named[2].padStart(2, "0")}`;
  }
  return date && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : null;
}
function timestamp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const n = Date.parse(raw);
  return Number.isFinite(n) ? new Date(n).toISOString() : null;
}
function money(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(String(raw).replace(/[$,]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
}
export function statusChecked(status: OpportunitySnapshot["status"], deadline: string | null, timeZone = "America/New_York") {
  return status === "Open" && deadline && deadline < today(timeZone) ? "Closed" as const : status;
}
export function opportunityStatus(opportunity: OpportunitySnapshot) {
  return statusChecked(opportunity.status, opportunity.deadline,
    opportunity.provenance?.sourceId === "california-grants-portal" ? "America/Los_Angeles" : "America/New_York");
}
function remoteStatus(raw: unknown, deadline: string | null): OpportunitySnapshot["status"] {
  const status = typeof raw === "string" ? raw.toLowerCase() : "";
  const mapped: Record<string, OpportunitySnapshot["status"]> = { posted: "Open", open: "Open", forecasted: "Forecasted", closed: "Closed", archived: "Archived" };
  return statusChecked(mapped[status] ?? (deadline && deadline < today() ? "Closed" : "Unknown"), deadline);
}
function blankOpportunity(id: string, checked: string): OpportunitySnapshot {
  return { id: `federal-${id}`, title: "", agency: "", number: "", source: "federal", sourceUrl: `https://www.grants.gov/search-results-detail/${id}`, status: "Unknown", deadline: null, fundingMin: null, fundingMax: null, description: "", eligibility: null, eligibleApplicantTypes: [], category: "", states: [], requiresMatch: null, matchPercent: null, postedDate: null, updatedAt: null, lastCheckedAt: checked, isDemo: false, savedId: null, warning: null };
}

type Cached<T> = { value: T; fetchedAt: string; cacheStatus: "live" | "cached" | "stale"; warning: string | null };
const inFlight = new Map<string, Promise<Cached<unknown>>>();
async function cachedRequest<T>(endpoint: string, body: unknown, schema: z.ZodType<T>, ttl: number): Promise<Cached<T>> {
  const key = createHash("sha256").update(JSON.stringify([endpoint, body])).digest("hex");
  const [cached] = await db.select().from(grantsCache).where(eq(grantsCache.key, key));
  const parsedCache = cached ? schema.safeParse(cached.data) : null;
  if (cached && parsedCache?.success && cached.expiresAt > new Date()) return { value: parsedCache.data, fetchedAt: cached.fetchedAt.toISOString(), cacheStatus: "cached", warning: null };
  const pending = inFlight.get(key);
  if (pending) return pending as Promise<Cached<T>>;
  const work = (async (): Promise<Cached<T>> => {
    try {
      const response = await fetch(`${API}/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
      if (!response.ok) throw new Error(`Grants.gov HTTP ${response.status}`);
      const envelope = publicEnvelope.parse(await response.json());
      if (envelope.errorcode !== 0) throw new Error(`Grants.gov error ${envelope.errorcode}`);
      const value = schema.parse(envelope.data);
      const fetchedAt = new Date();
      await db.insert(grantsCache).values({ key, data: value, fetchedAt, expiresAt: new Date(fetchedAt.getTime() + ttl) })
        .onConflictDoUpdate({ target: grantsCache.key, set: { data: value, fetchedAt, expiresAt: new Date(fetchedAt.getTime() + ttl) } });
      return { value, fetchedAt: fetchedAt.toISOString(), cacheStatus: "live", warning: null };
    } catch (error) {
      logger.warn({ endpoint, errorName: error instanceof Error ? error.name : "UnknownError" }, "Grants.gov request unavailable");
      if (cached && parsedCache?.success && Date.now() - cached.fetchedAt.getTime() < 86400000) {
        return { value: parsedCache.data, fetchedAt: cached.fetchedAt.toISOString(), cacheStatus: "stale", warning: "Grants.gov is currently unavailable. These are previously retrieved results, not a live refresh. Check the official notice for amendments and deadline times." };
      }
      fail(503, "Grants.gov could not be reached or returned an unexpected response. No live results are available. Please retry, or use manual state grant records.");
    }
  })();
  inFlight.set(key, work as Promise<Cached<unknown>>);
  try { return await work; } finally { inFlight.delete(key); }
}

export async function searchFederal(q = "", status = "posted", page = 1, pageSize = 12) {
  const body = { rows: pageSize, keyword: q, oppStatuses: status === "all" ? "posted|forecasted|closed|archived" : status, startRecordNum: (page - 1) * pageSize, eligibilities: "", agencies: "", aln: "", fundingCategories: "" };
  const result = await cachedRequest("search2", body, searchSchema, 10 * 60000);
  if (result.value.startRecord !== body.startRecordNum && result.value.oppHits.length > 0) fail(503, "Grants.gov did not honor the requested page. Please retry your search.");
  const items = result.value.oppHits.map((hit) => {
    const deadline = calendarDate(hit.closeDate);
    return { ...blankOpportunity(String(hit.id), result.fetchedAt), title: plainText(hit.title), agency: hit.agencyName || hit.agency || hit.agencyCode || "Agency not supplied", number: hit.number, deadline, status: remoteStatus(hit.oppStatus, deadline), postedDate: calendarDate(hit.openDate), warning: result.warning };
  });
  return { items, total: result.value.hitCount, page, pageSize, lastUpdated: result.fetchedAt, cacheStatus: result.cacheStatus, warning: result.warning };
}

export async function fetchFederal(id: string): Promise<OpportunitySnapshot> {
  if (!/^federal-\d+$/.test(id)) fail(404, "Opportunity not found.");
  const numericId = Number(id.slice(8));
  const result = await cachedRequest("fetchOpportunity", { opportunityId: numericId }, detailSchema, 15 * 60000);
  const data = result.value;
  if (data.id !== numericId) fail(503, "Grants.gov returned a different opportunity. Please retry.");
  const synopsis = data.synopsis ?? data.forecast;
  const deadline = calendarDate(synopsis?.responseDateStr ?? synopsis?.responseDate ?? synopsis?.estimatedApplicationDueDate);
  const status = remoteStatus(data.ost ?? (data.docType === "forecast" ? "forecasted" : ""), deadline);
  const notes = [
    result.warning,
    status === "Unknown" ? "Lifecycle status was not supplied. Verify whether applications are open on Grants.gov." : null,
    synopsis?.responseDateDesc ? `Deadline note: ${plainText(synopsis.responseDateDesc)}` : null,
    "Review the full notice, attachments, amendments, and exact deadline time before applying. Eligibility is not confirmed.",
  ].filter(Boolean).join(" ");
  return {
    ...blankOpportunity(String(data.id), result.fetchedAt),
    title: plainText(data.opportunityTitle), number: data.opportunityNumber,
    // synopsis.agencyName can contain a grant contact's name, not the funding agency.
    agency: plainText(data.agencyDetails?.agencyName || "") || plainText(data.owningAgencyCode || "") || "Agency not supplied",
    status, deadline, fundingMin: money(synopsis?.awardFloor), fundingMax: money(synopsis?.awardCeiling),
    description: plainText(synopsis?.synopsisDesc || synopsis?.forecastDesc || ""),
    eligibility: synopsis?.applicantEligibilityDesc ? plainText(synopsis.applicantEligibilityDesc) : null,
    eligibleApplicantTypes: (synopsis?.applicantTypes ?? []).map((x) => plainText(x.description)),
    category: (synopsis?.fundingActivityCategories ?? []).map((x) => plainText(x.description)).join(", "),
    requiresMatch: synopsis?.costSharing ?? null,
    postedDate: calendarDate(synopsis?.postingDateStr ?? synopsis?.postingDate),
    updatedAt: timestamp(synopsis?.lastUpdatedDate),
    warning: notes,
  };
}
