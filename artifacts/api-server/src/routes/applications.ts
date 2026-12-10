import { Router, type IRouter } from "express";
import { randomBytes } from "node:crypto";
import { and, eq, desc } from "drizzle-orm";
import { db, applications, pipeline } from "@workspace/db";
import { CreateApplicationBody, UpdateApplicationBody } from "@workspace/api-zod";
import { context, audit } from "../lib/workspace";
import { checkPipeline, checkProject } from "../lib/relations";
import { idParam, fail } from "../lib/errors";
import { applicationView } from "../lib/application-views";
import { initialSections, initialChecklist, applicationRevision } from "../lib/application-content";
import { printableApplication } from "../lib/application-print";

const router: IRouter = Router();
router.get("/applications", async (req, res) => {
  const ctx = context(req);
  const rows = await db.select().from(applications).where(eq(applications.organizationId, ctx.organizationId)).orderBy(desc(applications.updatedAt));
  res.json(await Promise.all(rows.map((row) => applicationView(row, ctx))));
});
router.post("/applications", async (req, res) => {
  const ctx = context(req), input = CreateApplicationBody.parse(req.body);
  const row = await db.transaction(async (tx) => {
    // Serialize creation for the same saved grant, avoiding duplicate-click races.
    await tx.select().from(pipeline).where(and(eq(pipeline.id, input.pipelineId), eq(pipeline.organizationId, ctx.organizationId))).for("update");
    const saved = await checkPipeline(tx, ctx, input.pipelineId);
    const [existing] = await tx.select().from(applications).where(and(eq(applications.pipelineId, saved.id), eq(applications.organizationId, ctx.organizationId)));
    if (existing) return existing;
    const project = await checkProject(tx, ctx, saved.projectId);
    const [created] = await tx.insert(applications).values({ organizationId: ctx.organizationId, pipelineId: saved.id, sections: initialSections(ctx.organization, project), checklist: initialChecklist() }).returning();
    if (["Identified", "Evaluating"].includes(saved.stage)) {
      await tx.update(pipeline).set({ stage: "Preparing", updatedAt: new Date() }).where(and(eq(pipeline.id, saved.id), eq(pipeline.organizationId, ctx.organizationId)));
      await audit(tx, ctx, `Changed stage from ${saved.stage} to Preparing`, "pipeline", saved.id);
    }
    await audit(tx, ctx, "Created editable application workspace; no submission was made", "application", created.id);
    return created;
  });
  res.status(201).json(await applicationView(row, ctx));
});
router.get("/applications/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req);
  const [row] = await db.select().from(applications).where(and(eq(applications.id, id), eq(applications.organizationId, ctx.organizationId)));
  if (!row) fail(404, "Application not found.");
  res.json(await applicationView(row, ctx));
});
router.patch("/applications/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req), input = UpdateApplicationBody.parse(req.body);
  if (input.sections && (input.sections.length < 1 || input.sections.length > 12 || new Set(input.sections.map((s) => s.id)).size !== input.sections.length)) fail(400, "Provide 1–12 unique application sections.");
  if (input.checklist && (input.checklist.length > 100 || new Set(input.checklist.map((item) => item.id)).size !== input.checklist.length)) fail(400, "Provide no more than 100 unique checklist items.");
  if (input.sections?.some((s) => !s.id.trim() || !s.title.trim()) || input.checklist?.some((c) => !c.id.trim() || !c.title.trim())) fail(400, "Section and checklist titles and identifiers cannot be blank.");
  if (!input.sections && !input.checklist) fail(400, "Provide sections or checklist changes.");
  const row = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(applications).where(and(eq(applications.id, id), eq(applications.organizationId, ctx.organizationId))).for("update");
    if (!current) fail(404, "Application not found.");
    if (applicationRevision(current) !== input.revision) fail(409, "This application changed in another tab or team member's session. Your changes have not been saved. Review the latest version before retrying.");
    const { revision: _revision, ...changes } = input;
    const [updated] = await tx.update(applications).set({ ...changes, updatedAt: new Date() }).where(and(eq(applications.id, id), eq(applications.organizationId, ctx.organizationId))).returning();
    await audit(tx, ctx, "Saved application draft or internal checklist", "application", id);
    return updated;
  });
  res.json(await applicationView(row, ctx));
});
router.get("/applications/:id/export", async (req, res) => {
  const ctx = context(req), id = idParam(req);
  if (req.query.format !== undefined && req.query.format !== "html" && req.query.format !== "markdown") fail(400, "Choose html or markdown export.");
  const [row] = await db.select().from(applications).where(and(eq(applications.id, id), eq(applications.organizationId, ctx.organizationId)));
  if (!row) fail(404, "Application not found.");
  const app = await applicationView(row, ctx);
  await db.transaction((tx) => audit(tx, ctx, "Exported a draft for human review; no submission was made", "application", id));
  if (req.query.format === "html") {
    const nonce = randomBytes(18).toString("base64");
    res.setHeader("Content-Security-Policy", `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
    res.setHeader("Content-Disposition", `inline; filename="municipal-application-${id}.html"`);
    res.type("text/html; charset=utf-8").send(printableApplication(app, `${ctx.organization.name} (${ctx.organization.state})`, nonce));
    return;
  }
  const lines = [
    `# ${app.pipeline.opportunity.title}`, "",
    `Municipality: ${ctx.organization.name} (${ctx.organization.state})`,
    "**DRAFT — HUMAN REVIEW REQUIRED**",
    `Exported: ${new Date().toISOString()}`, `Stage: ${app.pipeline.stage}`,
    `Official source: ${app.pipeline.opportunity.sourceUrl ?? "No verified source link recorded"}`,
    `Source last checked: ${app.pipeline.opportunity.lastCheckedAt}`, "",
    "This is a working draft, not a submitted application. Verify all statements, figures, eligibility, official forms, attachments and deadlines. Submit only through the agency's designated process.",
    "",
    ...app.sections.flatMap((section) => [`## ${section.title}`, `Staff review: ${section.reviewed ? "Marked reviewed" : "Not reviewed"}`, "", section.content || "[INFORMATION NEEDED: This section is empty.]", ""]),
    "## Internal checklist (verify against the official notice)", ...app.checklist.map((item) => `- [${item.done ? "x" : " "}] ${item.title}`), "",
    "## Missing information & review notes", ...app.missingInfo.map((info) => `- ${info}`), "",
    "## Private document index (files are not embedded)", ...app.documents.map((doc) => `- ${doc.name}`), "",
  ];
  res.attachment(`municipal-application-${id}.md`).type("text/markdown; charset=utf-8").send(lines.join("\n"));
});
export default router;
