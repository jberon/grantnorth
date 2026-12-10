import { and, eq } from "drizzle-orm";
import { projects, pipeline, awards } from "@workspace/db";
import type { Transaction, WorkspaceContext } from "./workspace";
import { fail } from "./errors";
import { z } from "zod";

export async function checkProject(tx: Transaction, ctx: WorkspaceContext, id?: string | null) {
  if (!id) return null;
  z.string().uuid().parse(id);
  const [project] = await tx.select().from(projects).where(and(eq(projects.id, id), eq(projects.organizationId, ctx.organizationId)));
  if (!project) fail(404, "Project not found in this municipality.");
  return project;
}
export async function checkPipeline(tx: Transaction, ctx: WorkspaceContext, id: string) {
  z.string().uuid().parse(id);
  const [record] = await tx.select().from(pipeline).where(and(eq(pipeline.id, id), eq(pipeline.organizationId, ctx.organizationId))).for("update");
  if (!record) fail(404, "Saved grant not found.");
  return record;
}
export async function checkAward(tx: Transaction, ctx: WorkspaceContext, id: string) {
  z.string().uuid().parse(id);
  const [record] = await tx.select().from(awards).where(and(eq(awards.id, id), eq(awards.organizationId, ctx.organizationId))).for("update");
  if (!record) fail(404, "Award not found.");
  return record;
}
