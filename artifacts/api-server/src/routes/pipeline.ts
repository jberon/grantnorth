import { Router, type IRouter } from "express";
import { and, eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db, pipeline, awards, documents, applications, tasks } from "@workspace/db";
import { ListPipelineQueryParams, SaveGrantBody, UpdatePipelineRecordBody } from "@workspace/api-zod";
import { context, audit, requireAdmin } from "../lib/workspace";
import { checkPipeline, checkProject } from "../lib/relations";
import { dateValid, fail, idParam } from "../lib/errors";
import { getOpportunity } from "../lib/opportunities";
import { pipelineView } from "../lib/views";
import { today } from "../lib/grants-gov";
import { queueObjectDeletion, processObjectDeletions } from "../lib/document-storage";
import { lockReminderWorkspace, cancelPending } from "../lib/reminders/store";

const router: IRouter = Router();
router.get("/pipeline", async (req, res) => {
  const ctx = context(req), query = ListPipelineQueryParams.parse(req.query);
  const filters = [eq(pipeline.organizationId, ctx.organizationId)];
  if (query.stage) filters.push(eq(pipeline.stage, query.stage));
  if (query.projectId) filters.push(eq(pipeline.projectId, z.string().uuid().parse(query.projectId)));
  const rows = await db.select().from(pipeline).where(and(...filters)).orderBy(desc(pipeline.updatedAt));
  res.json(await Promise.all(rows.map((row) => pipelineView(row, ctx))));
});
router.post("/pipeline", async (req, res) => {
  const ctx = context(req), input = SaveGrantBody.parse(req.body);
  const opportunity = await getOpportunity(input.opportunityId, ctx);
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    await checkProject(tx, ctx, input.projectId);
    const [created] = await tx.insert(pipeline).values({ organizationId: ctx.organizationId, opportunityId: opportunity.id, snapshot: { ...opportunity, savedId: null }, projectId: input.projectId ?? null, owner: input.owner ?? "", notes: input.notes ?? "", dueDate: opportunity.deadline })
      .onConflictDoNothing({ target: [pipeline.organizationId, pipeline.opportunityId] }).returning();
    if (created) {
      await audit(tx, ctx, `Saved opportunity: ${opportunity.title}`, "pipeline", created.id);
      return created;
    }
    const [existing] = await tx.select().from(pipeline).where(and(eq(pipeline.organizationId, ctx.organizationId), eq(pipeline.opportunityId, opportunity.id)));
    return existing;
  });
  res.status(201).json(await pipelineView(row, ctx, true));
});
router.get("/pipeline/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req);
  const [row] = await db.select().from(pipeline).where(and(eq(pipeline.id, id), eq(pipeline.organizationId, ctx.organizationId)));
  if (!row) fail(404, "Saved grant not found.");
  res.json(await pipelineView(row, ctx, true));
});
router.patch("/pipeline/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req), input = UpdatePipelineRecordBody.parse(req.body);
  dateValid(input.dueDate, "Due date"); dateValid(input.submissionDate, "Submission date"); dateValid(input.decisionDate, "Decision date");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const prior = await checkPipeline(tx, ctx, id);
    if (input.projectId !== undefined) await checkProject(tx, ctx, input.projectId);
    const [award] = await tx.select().from(awards).where(and(eq(awards.organizationId, ctx.organizationId), eq(awards.pipelineId, id)));
    if (input.stage === "Awarded" && !award) fail(409, "Use Record award to enter the actual award amount and performance period first.");
    if (award && input.stage && !["Awarded", "Closed"].includes(input.stage)) fail(409, "An award is recorded for this grant. Edit or remove that award before changing to a pre-award stage.");
    const values = { ...input, updatedAt: new Date(), ...(input.stage === "Submitted" && !input.submissionDate && !prior.submissionDate ? { submissionDate: today() } : {}) };
    const [updated] = await tx.update(pipeline).set(values).where(and(eq(pipeline.id, id), eq(pipeline.organizationId, ctx.organizationId))).returning();
    if ((input.dueDate !== undefined && input.dueDate !== prior.dueDate) ||
        (input.stage !== undefined && !["Identified", "Evaluating", "Preparing"].includes(input.stage))) {
      await cancelPending(tx, ctx.organizationId, "Saved-grant deadline changed, or grant submitted/closed.", { kind: "grant", recordIds: [id] });
    }
    await audit(tx, ctx, input.stage && input.stage !== prior.stage ? `Changed stage from ${prior.stage} to ${input.stage}${input.stage === "Submitted" ? " (external submission recorded; nothing submitted by this app)" : ""}` : "Updated saved grant details", "pipeline", id);
    return updated;
  });
  res.json(await pipelineView(row, ctx, true));
});
router.delete("/pipeline/:id", async (req, res) => {
  const ctx = requireAdmin(req), id = idParam(req);
  await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const row = await checkPipeline(tx, ctx, id);
    const [award] = await tx.select().from(awards).where(and(eq(awards.organizationId, ctx.organizationId), eq(awards.pipelineId, id)));
    if (award) fail(409, "Delete the linked award first. Its financial and reporting records must not be removed implicitly.");
    const linked = await tx.select({ objectPath: documents.objectPath }).from(documents)
      .innerJoin(applications, eq(applications.id, documents.applicationId))
      .where(and(eq(documents.organizationId, ctx.organizationId), eq(applications.organizationId, ctx.organizationId), eq(applications.pipelineId, id)));
    for (const object of linked) await queueObjectDeletion(tx, object.objectPath, object.objectPath.startsWith("/objects/uploads/") ? 20 * 60000 : 0);
    const linkedTasks = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.pipelineId, id), eq(tasks.organizationId, ctx.organizationId)));
    await cancelPending(tx, ctx.organizationId, "Saved grant removed.", { kind: "grant", recordIds: [id] });
    await cancelPending(tx, ctx.organizationId, "Task's saved grant removed.", { kind: "task", recordIds: linkedTasks.map((t) => t.id) });
    await tx.delete(pipeline).where(and(eq(pipeline.id, id), eq(pipeline.organizationId, ctx.organizationId)));
    await audit(tx, ctx, `Removed saved grant and its application drafts/tasks: ${row.snapshot.title}`, "pipeline", id);
  });
  void processObjectDeletions();
  res.json({ success: true });
});
export default router;
