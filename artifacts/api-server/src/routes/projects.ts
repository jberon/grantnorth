import { Router, type IRouter } from "express";
import { and, eq, desc, ilike, or, count } from "drizzle-orm";
import { db, projects, pipeline } from "@workspace/db";
import { CreateProjectBody, UpdateProjectBody, ListProjectsQueryParams, GetProjectResponse } from "@workspace/api-zod";
import { context, requireAdmin, audit } from "../lib/workspace";
import { dateRange, fail, idParam, currency } from "../lib/errors";

const router: IRouter = Router();
export async function projectView(row: typeof projects.$inferSelect, isDemo: boolean) {
  const [saved] = await db.select({ total: count() }).from(pipeline).where(and(eq(pipeline.organizationId, row.organizationId), eq(pipeline.projectId, row.id)));
  return GetProjectResponse.parse({ ...row, budget: Number(row.budget), fundingRequired: Number(row.fundingRequired), matchAvailable: Number(row.matchAvailable), savedGrants: saved.total, isDemo, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
}
router.get("/projects", async (req, res) => {
  const current = context(req);
  const query = ListProjectsQueryParams.parse(req.query);
  const filters = [eq(projects.organizationId, current.organizationId)];
  if (query.q) filters.push(or(ilike(projects.title, `%${query.q}%`), ilike(projects.description, `%${query.q}%`))!);
  if (query.sector) filters.push(eq(projects.sector, query.sector));
  if (query.status) filters.push(eq(projects.status, query.status));
  const rows = await db.select().from(projects).where(and(...filters)).orderBy(desc(projects.updatedAt));
  res.json(await Promise.all(rows.map((row) => projectView(row, current.isDemo))));
});
router.get("/projects/:id", async (req, res) => {
  const current = context(req);
  const [row] = await db.select().from(projects).where(and(eq(projects.id, idParam(req)), eq(projects.organizationId, current.organizationId)));
  if (!row) fail(404, "Project not found.");
  res.json(await projectView(row, current.isDemo));
});
router.post("/projects", async (req, res) => {
  const current = context(req);
  const input = CreateProjectBody.parse(req.body);
  dateRange(input.startDate, input.endDate);
  if (!input.title.trim()) fail(400, "Project title is required.");
  if (input.fundingRequired > input.budget || input.matchAvailable > input.budget) fail(400, "Funding requested and available match cannot each exceed the total project budget.");
  const row = await db.transaction(async (tx) => {
    const [created] = await tx.insert(projects).values({ ...input, title: input.title.trim(), budget: currency(input.budget, "Budget"), fundingRequired: currency(input.fundingRequired, "Funding required"), matchAvailable: currency(input.matchAvailable, "Available match"), organizationId: current.organizationId }).returning();
    await audit(tx, current, `Created project: ${created.title}`, "project", created.id);
    return created;
  });
  res.status(201).json(await projectView(row, current.isDemo));
});
router.put("/projects/:id", async (req, res) => {
  const current = context(req); const id = idParam(req);
  const input = UpdateProjectBody.parse(req.body);
  dateRange(input.startDate, input.endDate);
  if (!input.title.trim()) fail(400, "Project title is required.");
  if (input.fundingRequired > input.budget || input.matchAvailable > input.budget) fail(400, "Funding requested and available match cannot each exceed the total project budget.");
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx.update(projects).set({ ...input, title: input.title.trim(), budget: currency(input.budget, "Budget"), fundingRequired: currency(input.fundingRequired, "Funding required"), matchAvailable: currency(input.matchAvailable, "Available match"), updatedAt: new Date() }).where(and(eq(projects.id, id), eq(projects.organizationId, current.organizationId))).returning();
    if (!updated) fail(404, "Project not found.");
    await audit(tx, current, `Updated project: ${updated.title}`, "project", id);
    return updated;
  });
  res.json(await projectView(row, current.isDemo));
});
router.delete("/projects/:id", async (req, res) => {
  const current = requireAdmin(req); const id = idParam(req);
  await db.transaction(async (tx) => {
    const [linked] = await tx.select({ id: pipeline.id }).from(pipeline).where(and(eq(pipeline.organizationId, current.organizationId), eq(pipeline.projectId, id))).limit(1);
    if (linked) fail(409, "Unlink this project from saved grants before deleting it.");
    const [deleted] = await tx.delete(projects).where(and(eq(projects.id, id), eq(projects.organizationId, current.organizationId))).returning();
    if (!deleted) fail(404, "Project not found.");
    await audit(tx, current, `Deleted project: ${deleted.title}`, "project", id);
  });
  res.json({ success: true });
});
export default router;
