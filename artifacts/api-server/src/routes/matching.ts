import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, projects, localGrants, type OpportunitySnapshot } from "@workspace/db";
import { GetProjectMatchesResponse } from "@workspace/api-zod";
import { context } from "../lib/workspace";
import { idParam, fail } from "../lib/errors";
import { assessMatch, sectorTerms } from "../lib/matching";
import { searchFederal, fetchFederal } from "../lib/grants-gov";
import { withSavedId } from "../lib/opportunities";

const router: IRouter = Router();
router.get("/projects/:id/matches", async (req, res) => {
  const ctx = context(req);
  const [project] = await db.select().from(projects).where(and(eq(projects.id, idParam(req)), eq(projects.organizationId, ctx.organizationId)));
  if (!project) fail(404, "Project not found.");
  const locals = await db.select().from(localGrants).where(eq(localGrants.organizationId, ctx.organizationId));
  const candidates: OpportunitySnapshot[] = locals.map((row) => row.data);
  let lastUpdated = new Date().toISOString(), warning: string | null = null;
  try {
    const search = await searchFederal(sectorTerms[project.sector]?.[0] ?? project.sector, "posted", 1, 9);
    lastUpdated = search.lastUpdated; warning = search.warning;
    let failures = 0;
    for (let i = 0; i < search.items.length; i += 3) {
      const batch = await Promise.allSettled(search.items.slice(i, i + 3).map((item) => fetchFederal(item.id)));
      for (const result of batch) {
        if (result.status === "fulfilled") candidates.push(result.value);
        else failures++;
      }
    }
    if (failures) warning = [warning, `${failures} federal detail requests were unavailable and are not included. This is not an exhaustive grant search.`].filter(Boolean).join(" ");
  } catch (error) {
    if (!candidates.length) throw error;
    warning = "Federal discovery is currently unavailable. Only this municipality's local records are assessed; no substitute live data has been generated.";
  }
  const items = await Promise.all(candidates.map(async (grant) => ({
    opportunity: await withSavedId(grant, ctx.organizationId), match: assessMatch(project, ctx.organization, grant),
  })));
  items.sort((a, b) => b.match.score - a.match.score);
  res.json(GetProjectMatchesResponse.parse({ projectId: project.id, items, lastUpdated, warning: [warning, "Exploratory shortlist from up to nine federal keyword results plus your local records, not a comprehensive eligibility review."].filter(Boolean).join(" ") }));
});
export default router;
