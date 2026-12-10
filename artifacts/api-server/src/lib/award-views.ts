import { and, eq, asc, desc } from "drizzle-orm";
import { db, awards, pipeline, projects, expenses, milestones } from "@workspace/db";
import { GetAwardResponse, CreateExpenseResponse, CreateMilestoneResponse } from "@workspace/api-zod";
import type { WorkspaceContext } from "./workspace";
import { fail } from "./errors";

export const expenseView = (row: typeof expenses.$inferSelect) => CreateExpenseResponse.parse({ ...row, amount: Number(row.amount) });
export const milestoneView = (row: typeof milestones.$inferSelect) => CreateMilestoneResponse.parse(row);
export async function awardView(row: typeof awards.$inferSelect, ctx: WorkspaceContext) {
  const [saved] = await db.select().from(pipeline).where(and(eq(pipeline.id, row.pipelineId), eq(pipeline.organizationId, ctx.organizationId)));
  if (!saved) fail(404, "Saved grant not found.");
  const [projectRows, spend, reports] = await Promise.all([
    saved.projectId ? db.select({ title: projects.title }).from(projects).where(and(eq(projects.id, saved.projectId), eq(projects.organizationId, ctx.organizationId))) : [],
    db.select().from(expenses).where(and(eq(expenses.awardId, row.id), eq(expenses.organizationId, ctx.organizationId))).orderBy(desc(expenses.date)),
    db.select().from(milestones).where(and(eq(milestones.awardId, row.id), eq(milestones.organizationId, ctx.organizationId))).orderBy(asc(milestones.dueDate)),
  ]);
  const spent = Math.round(spend.reduce((sum, expense) => sum + Number(expense.amount), 0) * 100) / 100;
  return GetAwardResponse.parse({ ...row, amount: Number(row.amount), title: saved.snapshot.title, agency: saved.snapshot.agency, projectTitle: projectRows[0]?.title ?? null, spent, remaining: Math.round((Number(row.amount) - spent) * 100) / 100, expenses: spend.map(expenseView), milestones: reports.map(milestoneView), isDemo: ctx.isDemo });
}
