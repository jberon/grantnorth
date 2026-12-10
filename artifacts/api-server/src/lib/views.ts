import { and, eq, desc, or } from "drizzle-orm";
import { db, pipeline, projects, applications, awards, tasks, activity } from "@workspace/db";
import { GetPipelineRecordResponse, ListActivityResponse, ListTasksResponseItem } from "@workspace/api-zod";
import type { WorkspaceContext } from "./workspace";
import { opportunityStatus } from "./grants-gov";

export const activityView = (rows: (typeof activity.$inferSelect)[]) =>
  ListActivityResponse.parse(rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })));

export async function pipelineView(row: typeof pipeline.$inferSelect, ctx: WorkspaceContext, includeHistory = false) {
  const [projectRows, appRows, awardRows] = await Promise.all([
    row.projectId ? db.select({ title: projects.title }).from(projects).where(and(eq(projects.organizationId, ctx.organizationId), eq(projects.id, row.projectId))) : [],
    db.select({ id: applications.id }).from(applications).where(and(eq(applications.organizationId, ctx.organizationId), eq(applications.pipelineId, row.id))),
    db.select({ id: awards.id }).from(awards).where(and(eq(awards.organizationId, ctx.organizationId), eq(awards.pipelineId, row.id))),
  ]);
  const ids = [row.id, appRows[0]?.id, awardRows[0]?.id].filter((id): id is string => !!id);
  const history = includeHistory ? await db.select().from(activity).where(and(eq(activity.organizationId, ctx.organizationId), or(...ids.map((id) => eq(activity.entityId, id))))).orderBy(desc(activity.createdAt)).limit(50) : [];
  const synced = row.snapshot.source === "federal" || row.snapshot.source === "state_feed";
  const stale = synced && Date.now() - Date.parse(row.snapshot.lastCheckedAt) > (row.snapshot.source === "state_feed" ? 60 : 15) * 60000;
  return GetPipelineRecordResponse.parse({
    ...row,
    opportunity: { ...row.snapshot, status: opportunityStatus(row.snapshot), savedId: row.id, warning: stale ? "Saved snapshot. Open the opportunity details for a current source check. " + (row.snapshot.warning ?? "") : row.snapshot.warning },
    projectTitle: projectRows[0]?.title ?? null,
    applicationId: appRows[0]?.id ?? null, awardId: awardRows[0]?.id ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), history: activityView(history), isDemo: ctx.isDemo,
  });
}
export async function taskView(row: typeof tasks.$inferSelect) {
  const [grant] = row.pipelineId ? await db.select({ snapshot: pipeline.snapshot }).from(pipeline).where(and(eq(pipeline.id, row.pipelineId), eq(pipeline.organizationId, row.organizationId))) : [];
  return ListTasksResponseItem.parse({ ...row, pipelineId: row.pipelineId ?? null, grantTitle: grant?.snapshot.title ?? null, createdAt: row.createdAt.toISOString(), completedAt: row.completedAt?.toISOString() ?? null });
}
