import { Router, type IRouter } from "express";
import { and, eq, desc } from "drizzle-orm";
import { db, awards, pipeline, milestones } from "@workspace/db";
import { CreateAwardBody, UpdateAwardBody } from "@workspace/api-zod";
import { context, audit, requireAdmin } from "../lib/workspace";
import { checkPipeline, checkAward } from "../lib/relations";
import { idParam, fail, dateRange, dateValid, currency } from "../lib/errors";
import { awardView } from "../lib/award-views";
import { lockReminderWorkspace, cancelPending } from "../lib/reminders/store";

const router: IRouter = Router();
router.get("/awards", async (req, res) => {
  const ctx = context(req);
  const rows = await db.select().from(awards).where(eq(awards.organizationId, ctx.organizationId)).orderBy(desc(awards.awardDate));
  res.json(await Promise.all(rows.map((row) => awardView(row, ctx))));
});
router.post("/awards", async (req, res) => {
  const ctx = context(req), input = CreateAwardBody.parse(req.body);
  dateValid(input.awardDate, "Award date"); dateRange(input.periodStart, input.periodEnd);
  if (input.amount < 0.01) fail(400, "Record the actual award amount, greater than zero.");
  const amount = currency(input.amount, "Award amount");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const saved = await checkPipeline(tx, ctx, input.pipelineId);
    const [existing] = await tx.select().from(awards).where(and(eq(awards.pipelineId, saved.id), eq(awards.organizationId, ctx.organizationId)));
    if (existing) fail(409, "An award is already recorded. Edit the existing award.");
    const [created] = await tx.insert(awards).values({ ...input, amount, organizationId: ctx.organizationId }).returning();
    await tx.update(pipeline).set({ stage: "Awarded", decisionDate: input.awardDate, updatedAt: new Date() }).where(and(eq(pipeline.id, saved.id), eq(pipeline.organizationId, ctx.organizationId)));
    await cancelPending(tx, ctx.organizationId, "Grant awarded; application deadline reminders stopped.", { kind: "grant", recordIds: [saved.id] });
    await audit(tx, ctx, `Recorded an actual award of $${amount}; stage changed from ${saved.stage} to Awarded`, "award", created.id);
    return created;
  });
  res.status(201).json(await awardView(row, ctx));
});
router.get("/awards/:id", async (req, res) => {
  const ctx = context(req);
  const [row] = await db.select().from(awards).where(and(eq(awards.id, idParam(req)), eq(awards.organizationId, ctx.organizationId)));
  if (!row) fail(404, "Award not found.");
  res.json(await awardView(row, ctx));
});
router.patch("/awards/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req), input = UpdateAwardBody.parse(req.body);
  if (!Object.keys(input).length) fail(400, "No award changes were provided.");
  dateValid(input.awardDate, "Award date"); dateValid(input.completedDate, "Completion date");
  if (input.amount !== undefined && input.amount < 0.01) fail(400, "Actual award amount must be greater than zero.");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const prior = await checkAward(tx, ctx, id);
    dateRange(input.periodStart ?? prior.periodStart, input.periodEnd ?? prior.periodEnd);
    const [updated] = await tx.update(awards).set({ ...input, amount: input.amount === undefined ? undefined : currency(input.amount, "Award amount") }).where(and(eq(awards.id, id), eq(awards.organizationId, ctx.organizationId))).returning();
    if (input.completedDate) {
      const reports = await tx.select({ id: milestones.id }).from(milestones).where(and(eq(milestones.awardId, id), eq(milestones.organizationId, ctx.organizationId)));
      await cancelPending(tx, ctx.organizationId, "Award completed.", { kind: "milestone", recordIds: reports.map((r) => r.id) });
    }
    if (input.completedDate !== undefined || input.awardDate !== undefined) {
      await tx.update(pipeline).set({ ...(input.completedDate !== undefined ? { stage: input.completedDate ? "Closed" as const : "Awarded" as const } : {}), ...(input.awardDate ? { decisionDate: input.awardDate } : {}), updatedAt: new Date() })
        .where(and(eq(pipeline.id, prior.pipelineId), eq(pipeline.organizationId, ctx.organizationId)));
    }
    await audit(tx, ctx, input.completedDate ? `Recorded award completion on ${input.completedDate}` : "Updated actual award details", "award", id);
    return updated;
  });
  res.json(await awardView(row, ctx));
});
router.delete("/awards/:id", async (req, res) => {
  const ctx = requireAdmin(req), id = idParam(req);
  await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const prior = await checkAward(tx, ctx, id);
    const saved = await checkPipeline(tx, ctx, prior.pipelineId);
    const reports = await tx.select({ id: milestones.id }).from(milestones).where(and(eq(milestones.awardId, id), eq(milestones.organizationId, ctx.organizationId)));
    await cancelPending(tx, ctx.organizationId, "Award removed.", { kind: "milestone", recordIds: reports.map((r) => r.id) });
    await tx.delete(awards).where(and(eq(awards.id, id), eq(awards.organizationId, ctx.organizationId)));
    const stage = saved.submissionDate ? "Submitted" as const : "Evaluating" as const;
    await tx.update(pipeline).set({ stage, decisionDate: null, updatedAt: new Date() }).where(and(eq(pipeline.id, saved.id), eq(pipeline.organizationId, ctx.organizationId)));
    await audit(tx, ctx, `Removed award, manual expenses and milestones; saved grant returned to ${stage}`, "pipeline", saved.id);
  });
  res.json({ success: true });
});
export default router;
