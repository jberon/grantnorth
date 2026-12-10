import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { z } from "zod";
import { parse as parseCsv } from "csv-parse/sync";
import { and, eq, desc } from "drizzle-orm";
import { db, localGrants, pipeline, type OpportunitySnapshot } from "@workspace/db";
import { SearchGrantsQueryParams, CreateStateGrantBody, UpdateStateGrantBody, ImportStateGrantsBody, SearchGrantsResponse, GetGrantResponse, ListGrantSourcesResponse } from "@workspace/api-zod";
import { context, audit, requireAdmin } from "../lib/workspace";
import { dateValid, fail, safeUrl, textId, usStates } from "../lib/errors";
import { searchFederal, statusChecked } from "../lib/grants-gov";
import { getOpportunity, withSavedId } from "../lib/opportunities";
import { listStateFeedSources, searchStateFeeds } from "../lib/state-feeds";

const router: IRouter = Router();
type StateInput = z.infer<typeof CreateStateGrantBody>;
function validateState(input: StateInput) {
  if (!usStates.has(input.state)) fail(400, "Choose a valid U.S. state or territory.");
  if (!input.title.trim() || !input.agency.trim()) fail(400, "A grant title and agency are required.");
  dateValid(input.deadline, "Deadline"); safeUrl(input.sourceUrl);
  if (input.fundingMin != null && input.fundingMax != null && input.fundingMin > input.fundingMax) fail(400, "Minimum award cannot exceed the maximum award.");
  if (input.requiresMatch === false && input.matchPercent != null && input.matchPercent > 0) fail(400, "A grant with no match requirement cannot have a positive match percentage.");
}
function stateRecord(input: StateInput, isDemo: boolean, id = `state-${randomUUID()}`, method: "manual" | "csv" = "manual"): OpportunitySnapshot {
  const now = new Date().toISOString();
   return { id, title: input.title.trim(), agency: input.agency.trim(), number: input.number || "", source: "state", sourceUrl: input.sourceUrl || null, status: statusChecked(input.status ?? "Open", input.deadline ?? null), deadline: input.deadline ?? null, fundingMin: input.fundingMin ?? null, fundingMax: input.fundingMax ?? null, description: input.description, eligibility: input.eligibility ?? null, eligibleApplicantTypes: input.eligibleApplicantTypes ?? [], category: input.category, states: [input.state], requiresMatch: input.requiresMatch ?? null, matchPercent: input.matchPercent ?? null, postedDate: null, updatedAt: now, lastCheckedAt: now, isDemo, savedId: null,
     warning: `${method === "csv" ? "CSV-imported" : "Manually entered"} record; not an integrated state feed. The source and eligibility have not been independently verified.`,
     provenance: { method, publisher: "Your municipal workspace", sourceId: null, recordId: id, catalogUrl: null, feedUrl: null },
   };
}

router.get("/grants", async (req, res) => {
  const current = context(req);
  const query = SearchGrantsQueryParams.parse(req.query);
  const page = query.page ?? 1, pageSize = query.pageSize ?? 12;
  if (query.state && !usStates.has(query.state)) fail(400, "Choose a valid U.S. state or territory.");
  if ((query.source ?? "federal") === "federal") {
    if (query.status === "unknown") fail(400, "Grants.gov does not support an unknown-status search. Choose All statuses.");
    const result = await searchFederal(query.q, query.status, page, pageSize);
    result.items = await Promise.all(result.items.map((item) => withSavedId(item, current.organizationId)));
    res.json(SearchGrantsResponse.parse(result)); return;
  }
  if (query.source === "state_feed") {
    const result = await searchStateFeeds(query.state ?? current.organization.state, query.q, query.status, page, pageSize);
    result.items = await Promise.all(result.items.map((item) => withSavedId(item, current.organizationId)));
    res.json(SearchGrantsResponse.parse(result)); return;
  }
  const rows = await db.select().from(localGrants).where(eq(localGrants.organizationId, current.organizationId)).orderBy(desc(localGrants.updatedAt));
  const states: Record<string, string> = { posted: "Open", forecasted: "Forecasted", closed: "Closed", archived: "Archived", unknown: "Unknown" };
  const items = rows.map((row) => ({ ...row.data, status: statusChecked(row.data.status, row.data.deadline) })).filter((row) =>
    row.source === "state" && (!query.state || row.states.includes(query.state)) && (!query.q || `${row.title} ${row.agency} ${row.description}`.toLowerCase().includes(query.q.toLowerCase())) &&
    (query.status === "all" || row.status === states[query.status ?? "posted"]));
  res.json(SearchGrantsResponse.parse({ items: await Promise.all(items.slice((page - 1) * pageSize, page * pageSize).map((row) => withSavedId(row, current.organizationId))), total: items.length, page, pageSize, lastUpdated: rows[0]?.updatedAt.toISOString() ?? null, cacheStatus: "local", warning: "These are your municipality's manual or CSV-imported records, not automatically synced feed results. Use the State · official feeds tab for connected sources." }));
});
router.get("/grants/sources", async (req, res) => {
  context(req);
  res.json(ListGrantSourcesResponse.parse(await listStateFeedSources()));
});
router.post("/grants", async (req, res) => {
  const current = context(req);
  const input = CreateStateGrantBody.parse(req.body); validateState(input);
  const data = stateRecord(input, current.isDemo);
  await db.transaction(async (tx) => {
    await tx.insert(localGrants).values({ id: data.id, organizationId: current.organizationId, data });
    await audit(tx, current, `Entered state grant: ${data.title}`, "grant", data.id);
  });
  res.status(201).json(GetGrantResponse.parse(data));
});
router.post("/grants/import", async (req, res) => {
  const current = context(req);
  const { csv } = ImportStateGrantsBody.parse(req.body);
  let rows: Record<string, string>[];
  try { rows = parseCsv(csv, { columns: true, bom: true, skip_empty_lines: true, trim: true, max_record_size: 50000 }) as Record<string, string>[]; }
  catch { fail(400, "Invalid CSV. Use the template headers and quote values containing commas or newlines."); }
  if (rows.length === 0 || rows.length > 200) fail(400, "Import between 1 and 200 state grant records at a time.");
  const errors: string[] = [], entries: OpportunitySnapshot[] = [];
  const numberField = (v?: string) => v?.trim() ? Number(v.replace(/[$,]/g, "")) : null;
  const boolField = (v?: string) => !v?.trim() ? null : /^(true|yes|1)$/i.test(v) ? true : /^(false|no|0)$/i.test(v) ? false : v;
  rows.forEach((row, i) => {
    try {
      const parsed = CreateStateGrantBody.parse({
        title: row.title, agency: row.agency, state: row.state?.toUpperCase(), category: row.category, description: row.description,
        number: row.number || "", sourceUrl: row.sourceUrl || null, status: row.status || "Open", deadline: row.deadline || null,
        fundingMin: numberField(row.fundingMin), fundingMax: numberField(row.fundingMax), eligibility: row.eligibility || null,
        eligibleApplicantTypes: row.eligibleApplicantTypes ? row.eligibleApplicantTypes.split("|").map((v) => v.trim()) : [],
        requiresMatch: boolField(row.requiresMatch), matchPercent: numberField(row.matchPercent),
      });
      validateState(parsed); entries.push(stateRecord(parsed, current.isDemo, undefined, "csv"));
    } catch (error) {
      errors.push(`Row ${i + 2}: ${error instanceof z.ZodError ? error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") : error instanceof Error ? error.message : "Invalid values"}`);
    }
  });
  if (errors.length) { res.json({ imported: 0, errors }); return; }
  await db.transaction(async (tx) => {
    await tx.insert(localGrants).values(entries.map((data) => ({ id: data.id, organizationId: current.organizationId, data })));
    await audit(tx, current, `Imported ${entries.length} manually sourced state grants from CSV`, "import", randomUUID());
  });
  res.json({ imported: entries.length, errors: [] });
});
router.get("/grants/:id", async (req, res) => { res.json(GetGrantResponse.parse(await getOpportunity(textId(req), context(req)))); });
router.put("/grants/:id", async (req, res) => {
  const current = context(req), id = textId(req);
  if (!id.startsWith("state-")) fail(400, "Only manually entered state grant records can be edited.");
  const input = UpdateStateGrantBody.parse(req.body); validateState(input);
  const data = stateRecord(input, current.isDemo, id);
  await db.transaction(async (tx) => {
    const [row] = await tx.update(localGrants).set({ data, updatedAt: new Date() }).where(and(eq(localGrants.id, id), eq(localGrants.organizationId, current.organizationId))).returning();
    if (!row) fail(404, "State grant not found.");
    await tx.update(pipeline).set({ snapshot: data, updatedAt: new Date() }).where(and(eq(pipeline.organizationId, current.organizationId), eq(pipeline.opportunityId, id)));
    await audit(tx, current, `Updated manual state grant: ${data.title}`, "grant", id);
  });
  res.json(await withSavedId(data, current.organizationId));
});
router.delete("/grants/:id", async (req, res) => {
  const current = requireAdmin(req), id = textId(req);
  if (!id.startsWith("state-")) fail(400, "Only manual state grant records can be deleted.");
  await db.transaction(async (tx) => {
    const [saved] = await tx.select().from(pipeline).where(and(eq(pipeline.organizationId, current.organizationId), eq(pipeline.opportunityId, id)));
    if (saved) fail(409, "Remove this opportunity from your pipeline before deleting the manual record.");
    const [deleted] = await tx.delete(localGrants).where(and(eq(localGrants.organizationId, current.organizationId), eq(localGrants.id, id))).returning();
    if (!deleted) fail(404, "State grant not found.");
    await audit(tx, current, `Deleted manual state grant: ${deleted.data.title}`, "grant", id);
  });
  res.json({ success: true });
});
export default router;
