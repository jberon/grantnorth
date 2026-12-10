import { z } from "zod";
import type { OpportunitySnapshot } from "@workspace/db";
import { calendarDate, plainText, statusChecked } from "../grants-gov";

export const CALIFORNIA_FEED = {
  id: "california-grants-portal",
  name: "California Grants Portal",
  state: "CA",
  stateName: "California",
  catalogUrl: "https://data.ca.gov/dataset/california-grants-portal",
  feedUrl: "https://publish.data.ca.gov/api/3/action/datastore_search?resource_id=111c8c88-21f6-453c-ae2c-b4785a0624f5",
  coverage: "Grant and combined grant/loan notices published by participating California state agencies. Loan-only records are excluded. This is not every California funding program or nationwide state coverage. State-administered programs may use federal funds. The state publishes this dataset daily.",
  refreshIntervalMinutes: 60,
} as const;

const optionalText = z.string().nullable().optional();
export const californiaRecordSchema = z.object({
  PortalID: z.coerce.number().int().positive(),
  Title: z.string().trim().min(1),
  AgencyDept: z.string().trim().min(1),
  Status: z.string(),
  Type: z.string(),
  GrantID: optionalText,
  LastUpdated: optionalText,
  Categories: optionalText,
  Purpose: optionalText,
  Description: optionalText,
  ApplicantType: optionalText,
  ApplicantTypeNotes: optionalText,
  Geography: optionalText,
  FundingSource: optionalText,
  FundingSourceNotes: optionalText,
  MatchingFunds: optionalText,
  MatchingFundsNotes: optionalText,
  EstAmounts: optionalText,
  OpenDate: optionalText,
  ApplicationDeadline: optionalText,
  GrantURL: optionalText,
});
export type CaliforniaRecord = z.infer<typeof californiaRecordSchema>;
const pageSchema = z.object({
  success: z.literal(true),
  result: z.object({
    total: z.number().int().nonnegative().max(10000),
    records: z.array(californiaRecordSchema),
  }),
});

// EstAmounts is PER AWARD. EstAvailFunds is the entire program's funding and
// must never be substituted for an individual municipality's potential award.
export function perAwardRange(raw: string | null | undefined): { fundingMin: number | null; fundingMax: number | null } {
  const money = "\\$?([0-9]+(?:,[0-9]{3})*(?:\\.[0-9]{1,2})?)";
  const single = raw?.trim().match(new RegExp(`^${money}$`));
  const range = raw?.trim().match(new RegExp(`^Between ${money} and ${money}$`, "i"));
  const amount = (s: string) => Number(s.replace(/,/g, ""));
  if (single) return { fundingMin: amount(single[1]), fundingMax: amount(single[1]) };
  if (range && amount(range[1]) <= amount(range[2])) return { fundingMin: amount(range[1]), fundingMax: amount(range[2]) };
  return { fundingMin: null, fundingMax: null };
}

const clean = (s: string | null | undefined) => s ? plainText(s) : "";
export function normalizeCalifornia(record: CaliforniaRecord, retrievedAt: string): OpportunitySnapshot | null {
  if (!record.Type.split(";").some((type) => type.trim().toLowerCase() === "grant")) return null;
  const deadline = calendarDate(record.ApplicationDeadline);
  const statuses: Record<string, OpportunitySnapshot["status"]> = { active: "Open", forecasted: "Forecasted", closed: "Closed", archived: "Archived" };
  const match = record.MatchingFunds?.trim();
  // California's percentage is not documented as a % of TOTAL eligible cost,
  // which is the app's manual matchPercent convention. Preserve it as text.
  const matchNumber = match?.match(/^(\d+(?:\.\d+)?)%$/);
  const requiresMatch = match === "Not Required" ? false : matchNumber ? Number(matchNumber[1]) > 0 : null;
  const eligibility = [
    clean(record.ApplicantTypeNotes),
    record.Geography ? `Eligible geography: ${clean(record.Geography)}` : "",
  ].filter(Boolean).join("\n\n");
  const description = [
    clean(record.Purpose), clean(record.Description),
    record.EstAmounts ? `Estimated amount per award (source text): ${clean(record.EstAmounts)}` : "",
    match ? `Matching funds (source text): ${clean(match)}${record.MatchingFundsNotes ? ` — ${clean(record.MatchingFundsNotes)}` : ""}` : "",
    record.FundingSource ? `Funding origin (source text): ${clean(record.FundingSource)}${record.FundingSourceNotes ? ` — ${clean(record.FundingSourceNotes)}` : ""}` : "",
  ].filter(Boolean).join("\n\n");
  return {
    id: `statefeed-ca-${record.PortalID}`,
    title: clean(record.Title), agency: clean(record.AgencyDept), number: clean(record.GrantID),
    source: "state_feed",
    // PortalID is the durable public notice identifier; CSV _id is not.
    sourceUrl: `https://www.grants.ca.gov/?p=${record.PortalID}`,
    status: statusChecked(statuses[record.Status.toLowerCase()] ?? "Unknown", deadline, "America/Los_Angeles"),
    deadline, ...perAwardRange(record.EstAmounts), description,
    eligibility: eligibility || null,
    eligibleApplicantTypes: (record.ApplicantType ?? "").split(";").map(clean).filter(Boolean),
    category: clean(record.Categories), states: ["CA"], requiresMatch, matchPercent: null,
    postedDate: calendarDate(record.OpenDate),
    // The export does not state a timezone for LastUpdated: keep its calendar
    // date, rather than inventing a UTC instant.
    updatedAt: calendarDate(record.LastUpdated),
    lastCheckedAt: retrievedAt, isDemo: false, savedId: null,
    warning: [
      "Official state-agency feed; your municipality's eligibility is not confirmed. Public Agency is a broad applicant category, not a determination that every city qualifies.",
      record.ApplicationDeadline ? `Deadline as published: ${clean(record.ApplicationDeadline)}. Verify the exact time and timezone on the official notice.` : "No application deadline was supplied.",
      !record.ApplicantTypeNotes ? "Detailed applicant eligibility was not supplied in this feed." : "",
      requiresMatch ? "The source's match percentage is preserved in the description; its calculation basis must be verified." : "",
      record.Type.toLowerCase().includes("loan") ? "This notice combines grants and loans; confirm which funding must be repaid." : "",
    ].filter(Boolean).join(" "),
    provenance: {
      method: "api", publisher: CALIFORNIA_FEED.name, sourceId: CALIFORNIA_FEED.id,
      recordId: String(record.PortalID), catalogUrl: CALIFORNIA_FEED.catalogUrl, feedUrl: CALIFORNIA_FEED.feedUrl,
    },
  };
}

async function boundedJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new Error(`Official feed HTTP ${response.status}`);
  if (!response.body) throw new Error("Official feed returned no response body");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8_000_000) throw new Error("Official feed response exceeded the size limit");
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => undefined); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/** A complete, validated refresh or an error — never a successful partial page. */
export async function fetchCaliforniaFeed(retrievedAt: string, fetcher: typeof fetch = fetch): Promise<OpportunitySnapshot[]> {
  const records: CaliforniaRecord[] = [], ids = new Set<number>();
  const deadline = AbortSignal.timeout(60000);
  let expectedTotal: number | undefined;
  do {
    const url = new URL(CALIFORNIA_FEED.feedUrl);
    url.searchParams.set("limit", "500");
    url.searchParams.set("offset", String(records.length));
    url.searchParams.set("sort", "PortalID asc");
    const response = await fetcher(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.any([deadline, AbortSignal.timeout(20000)]),
    });
    const { result } = pageSchema.parse(await boundedJson(response));
    if (expectedTotal !== undefined && expectedTotal !== result.total) throw new Error("Official feed changed during pagination; retry a complete refresh");
    expectedTotal = result.total;
    if (!result.records.length && records.length < expectedTotal) throw new Error("Official feed pagination stopped before the reported total");
    for (const record of result.records) {
      if (ids.has(record.PortalID)) throw new Error("Official feed repeated a notice during pagination");
      ids.add(record.PortalID);
      records.push(record);
    }
    if (records.length > expectedTotal) throw new Error("Official feed returned more records than its reported total");
  } while (records.length < expectedTotal);
  return records.map((record) => normalizeCalifornia(record, retrievedAt)).filter((record): record is OpportunitySnapshot => record !== null);
}
