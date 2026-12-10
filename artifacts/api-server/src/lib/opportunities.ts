import { and, eq } from "drizzle-orm";
import { db, localGrants, pipeline, type OpportunitySnapshot } from "@workspace/db";
import type { WorkspaceContext } from "./workspace";
import { fetchFederal, opportunityStatus } from "./grants-gov";
import { fetchStateFeedOpportunity } from "./state-feeds";
import { fail } from "./errors";

export async function withSavedId(opportunity: OpportunitySnapshot, organizationId: string): Promise<OpportunitySnapshot> {
  const [saved] = await db.select({ id: pipeline.id }).from(pipeline).where(and(eq(pipeline.organizationId, organizationId), eq(pipeline.opportunityId, opportunity.id))).limit(1);
  return { ...opportunity, status: opportunityStatus(opportunity), savedId: saved?.id ?? null };
}
export async function getOpportunity(id: string, ctx: WorkspaceContext): Promise<OpportunitySnapshot> {
  if (/^federal-\d+$/.test(id)) return withSavedId(await fetchFederal(id), ctx.organizationId);
  if (id.startsWith("statefeed-")) return withSavedId(await fetchStateFeedOpportunity(id), ctx.organizationId);
  const [row] = await db.select().from(localGrants).where(and(eq(localGrants.id, id), eq(localGrants.organizationId, ctx.organizationId)));
  if (!row || (row.data.source === "demo" && !ctx.isDemo)) fail(404, "Opportunity not found.");
  return withSavedId(row.data, ctx.organizationId);
}
