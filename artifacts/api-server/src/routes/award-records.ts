import { Router, type IRouter } from "express";
import { and, eq } from "drizzle-orm";
import { db, expenses, milestones } from "@workspace/db";
import { CreateExpenseBody, UpdateExpenseBody, CreateMilestoneBody, UpdateMilestoneBody } from "@workspace/api-zod";
import { context, audit } from "../lib/workspace";
import { checkAward } from "../lib/relations";
import { idParam, fail, dateValid, currency } from "../lib/errors";
import { expenseView, milestoneView } from "../lib/award-views";
import { lockReminderWorkspace, cancelPending } from "../lib/reminders/store";

const router: IRouter = Router();
router.post("/awards/:id/expenses", async (req, res) => {
  const ctx = context(req), awardId = idParam(req), input = CreateExpenseBody.parse(req.body);
  dateValid(input.date, "Expense date");
  if (input.amount < 0.01 || !input.description.trim()) fail(400, "Provide an expense description and a positive amount.");
  const row = await db.transaction(async (tx) => {
    await checkAward(tx, ctx, awardId);
    const [created] = await tx.insert(expenses).values({ ...input, amount: currency(input.amount), awardId, organizationId: ctx.organizationId }).returning();
    await audit(tx, ctx, `Recorded manual expense of $${created.amount}: ${input.description}`, "award", awardId);
    return created;
  });
  res.status(201).json(expenseView(row));
});
router.put("/expenses/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req), input = UpdateExpenseBody.parse(req.body);
  dateValid(input.date, "Expense date");
  if (input.amount < 0.01 || !input.description.trim()) fail(400, "Provide an expense description and a positive amount.");
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx.update(expenses).set({ ...input, amount: currency(input.amount) }).where(and(eq(expenses.id, id), eq(expenses.organizationId, ctx.organizationId))).returning();
    if (!updated) fail(404, "Expense not found.");
    await audit(tx, ctx, `Updated manual expense: ${input.description}`, "award", updated.awardId);
    return updated;
  });
  res.json(expenseView(row));
});
router.delete("/expenses/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req);
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(expenses).where(and(eq(expenses.id, id), eq(expenses.organizationId, ctx.organizationId))).returning();
    if (!row) fail(404, "Expense not found.");
    await audit(tx, ctx, `Removed manual expense: ${row.description}`, "award", row.awardId);
  });
  res.json({ success: true });
});
router.post("/awards/:id/milestones", async (req, res) => {
  const ctx = context(req), awardId = idParam(req), input = CreateMilestoneBody.parse(req.body);
  dateValid(input.dueDate, "Milestone due date"); dateValid(input.completedDate, "Completion date");
  if (!input.title.trim()) fail(400, "A milestone title is required.");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    await checkAward(tx, ctx, awardId);
    const [created] = await tx.insert(milestones).values({ ...input, awardId, organizationId: ctx.organizationId }).returning();
    await audit(tx, ctx, `Created reporting milestone: ${input.title}`, "award", awardId);
    return created;
  });
  res.status(201).json(milestoneView(row));
});
router.put("/milestones/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req), input = UpdateMilestoneBody.parse(req.body);
  dateValid(input.dueDate, "Milestone due date"); dateValid(input.completedDate, "Completion date");
  if (!input.title.trim()) fail(400, "A milestone title is required.");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const [prior] = await tx.select().from(milestones).where(and(eq(milestones.id, id), eq(milestones.organizationId, ctx.organizationId)));
    const [updated] = await tx.update(milestones).set(input).where(and(eq(milestones.id, id), eq(milestones.organizationId, ctx.organizationId))).returning();
    if (!updated) fail(404, "Milestone not found.");
    if (prior.dueDate !== input.dueDate || prior.completedDate !== input.completedDate) {
      await cancelPending(tx, ctx.organizationId, "Reporting milestone completed or rescheduled.", { kind: "milestone", recordIds: [id] });
    }
    await audit(tx, ctx, `${input.completedDate ? "Completed" : "Updated"} reporting milestone: ${input.title}`, "award", updated.awardId);
    return updated;
  });
  res.json(milestoneView(row));
});
router.delete("/milestones/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req);
  await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const [row] = await tx.delete(milestones).where(and(eq(milestones.id, id), eq(milestones.organizationId, ctx.organizationId))).returning();
    if (!row) fail(404, "Milestone not found.");
    await cancelPending(tx, ctx.organizationId, "Reporting milestone removed.", { kind: "milestone", recordIds: [id] });
    await audit(tx, ctx, `Deleted reporting milestone: ${row.title}`, "award", row.awardId);
  });
  res.json({ success: true });
});
export default router;
