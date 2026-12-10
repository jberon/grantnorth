import { Router, type IRouter } from "express";
import { and, eq, desc } from "drizzle-orm";
import { z } from "zod";
import { db, tasks, members, usersTable } from "@workspace/db";
import { CreateTaskBody, UpdateTaskBody, ListTasksQueryParams } from "@workspace/api-zod";
import { context, audit } from "../lib/workspace";
import { checkPipeline } from "../lib/relations";
import { idParam, fail, dateValid } from "../lib/errors";
import { taskView } from "../lib/views";
import { lockReminderWorkspace, cancelPending } from "../lib/reminders/store";
import type { Transaction } from "../lib/workspace";

async function assignee(tx: Transaction, organizationId: string, userId?: string | null) {
  if (!userId) return null;
  const [member] = await tx.select({ user: usersTable }).from(members)
    .innerJoin(usersTable, eq(usersTable.id, members.userId))
    .where(and(eq(members.organizationId, organizationId), eq(members.userId, userId)));
  if (!member) fail(400, "Choose an assignee who is a current member of this municipality.");
  return [member.user.firstName, member.user.lastName].filter(Boolean).join(" ") || member.user.email || "Team member";
}

const router: IRouter = Router();
router.get("/tasks", async (req, res) => {
  const ctx = context(req), query = ListTasksQueryParams.parse(req.query);
  const filters = [eq(tasks.organizationId, ctx.organizationId)];
  if (query.pipelineId) filters.push(eq(tasks.pipelineId, z.string().uuid().parse(query.pipelineId)));
  const rows = await db.select().from(tasks).where(and(...filters)).orderBy(desc(tasks.createdAt));
  res.json(await Promise.all(rows.map(taskView)));
});
router.post("/tasks", async (req, res) => {
  const ctx = context(req), input = CreateTaskBody.parse(req.body);
  dateValid(input.dueDate, "Task due date");
  if (!input.title.trim()) fail(400, "Task title is required.");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    if (input.pipelineId) await checkPipeline(tx, ctx, input.pipelineId);
    const name = await assignee(tx, ctx.organizationId, input.assigneeUserId);
    const [created] = await tx.insert(tasks).values({ ...input, owner: name ?? input.owner, assigneeUserId: input.assigneeUserId ?? null, pipelineId: input.pipelineId ?? null, organizationId: ctx.organizationId, completedAt: input.status === "Completed" ? new Date() : null }).returning();
    await audit(tx, ctx, `Created task: ${input.title}`, "task", created.id);
    return created;
  });
  res.status(201).json(await taskView(row));
});
router.put("/tasks/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req), input = UpdateTaskBody.parse(req.body);
  dateValid(input.dueDate, "Task due date");
  if (!input.title.trim()) fail(400, "Task title is required.");
  const row = await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    if (input.pipelineId) await checkPipeline(tx, ctx, input.pipelineId);
    const [prior] = await tx.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.organizationId, ctx.organizationId))).for("update");
    if (!prior) fail(404, "Task not found.");
    const assigneeUserId = input.assigneeUserId === undefined ? (input.owner === prior.owner ? prior.assigneeUserId : null) : input.assigneeUserId;
    const name = await assignee(tx, ctx.organizationId, assigneeUserId);
    const [updated] = await tx.update(tasks).set({ ...input, owner: name ?? input.owner, assigneeUserId, pipelineId: input.pipelineId ?? null, completedAt: input.status === "Completed" ? prior.completedAt ?? new Date() : null }).where(and(eq(tasks.id, id), eq(tasks.organizationId, ctx.organizationId))).returning();
    if (input.status !== prior.status || input.dueDate !== prior.dueDate || assigneeUserId !== prior.assigneeUserId) {
      await cancelPending(tx, ctx.organizationId, "Task completed, reassigned, or rescheduled.", { kind: "task", recordIds: [id] });
    }
    await audit(tx, ctx, `${input.status === "Completed" && prior.status !== "Completed" ? "Completed" : "Updated"} task: ${input.title}`, "task", id);
    return updated;
  });
  res.json(await taskView(row));
});
router.delete("/tasks/:id", async (req, res) => {
  const ctx = context(req), id = idParam(req);
  await db.transaction(async (tx) => {
    await lockReminderWorkspace(tx, ctx.organizationId);
    const [row] = await tx.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.organizationId, ctx.organizationId))).returning();
    if (!row) fail(404, "Task not found.");
    await cancelPending(tx, ctx.organizationId, "Task removed.", { kind: "task", recordIds: [id] });
    await audit(tx, ctx, `Deleted task: ${row.title}`, "task", id);
  });
  res.json({ success: true });
});
export default router;
