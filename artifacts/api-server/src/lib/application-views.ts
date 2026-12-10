import { and, eq, asc } from "drizzle-orm";
import { db, applications, pipeline, projects, documents } from "@workspace/db";
import { GetApplicationResponse, CompleteDocumentUploadResponse } from "@workspace/api-zod";
import type { WorkspaceContext } from "./workspace";
import { fail } from "./errors";
import { pipelineView } from "./views";
import { missingApplicationInfo, applicationRevision } from "./application-content";

export const documentView = (row: typeof documents.$inferSelect) =>
  CompleteDocumentUploadResponse.parse({ ...row, createdAt: row.createdAt.toISOString() });

export async function applicationView(row: typeof applications.$inferSelect, ctx: WorkspaceContext) {
  const [saved] = await db.select().from(pipeline).where(and(eq(pipeline.id, row.pipelineId), eq(pipeline.organizationId, ctx.organizationId)));
  if (!saved) fail(404, "Saved grant not found.");
  const [project] = saved.projectId ? await db.select().from(projects).where(and(eq(projects.id, saved.projectId), eq(projects.organizationId, ctx.organizationId))) : [];
  const files = await db.select().from(documents).where(and(eq(documents.applicationId, row.id), eq(documents.organizationId, ctx.organizationId), eq(documents.ready, true))).orderBy(asc(documents.createdAt));
  return GetApplicationResponse.parse({ ...row, revision: applicationRevision(row), pipeline: await pipelineView(saved, ctx), sections: row.sections, checklist: row.checklist, documents: files.map(documentView), updatedAt: row.updatedAt.toISOString(), missingInfo: missingApplicationInfo(ctx.organization, project ?? null, row.sections) });
}
