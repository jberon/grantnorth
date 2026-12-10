import { and, eq, asc } from "drizzle-orm";
import type { NextFunction, Request, Response } from "express";
import { db, municipalities, members, activity } from "@workspace/db";
import { GetMunicipalityResponse, GetWorkspaceResponse } from "@workspace/api-zod";
import { ACTIVE_ORG_COOKIE } from "./security";
import { fail } from "./errors";

export type WorkspaceContext = {
  organization: typeof municipalities.$inferSelect;
  organizationId: string;
  role: "Admin" | "Member";
  actor: string;
  userId: string | null;
  isDemo: boolean;
};
declare global { namespace Express { interface Request { workspace?: WorkspaceContext; } } }

export async function resolveWorkspace(req: Request, selectionOverride?: string): Promise<WorkspaceContext | null> {
  if (req.isAuthenticated()) {
    const memberships = await db.select({ member: members, org: municipalities })
      .from(members).innerJoin(municipalities, eq(municipalities.id, members.organizationId))
      .where(and(eq(members.userId, req.user.id), eq(municipalities.isDemo, false)))
      .orderBy(asc(members.createdAt));
    const explicit = selectionOverride ?? req.get("x-municipality-id") ??
      (["GET", "HEAD"].includes(req.method) ? req.query.workspaceId : undefined);
    if (explicit !== undefined && (typeof explicit !== "string" || !/^[a-f0-9-]{36}$/i.test(explicit))) fail(400, "Invalid municipality selection.");
    const selected = explicit
      ? memberships.find((row) => row.org.id === explicit)
      : memberships.find((row) => row.org.id === req.cookies?.[ACTIVE_ORG_COOKIE]) ?? memberships[0];
    if (explicit && !selected) fail(403, "You no longer have access to the selected municipality. Choose another workspace.");
    if (!selected) return null;
    return {
      organization: selected.org, organizationId: selected.org.id, role: selected.member.role,
      actor: [req.user.firstName, req.user.lastName].filter(Boolean).join(" ") || req.user.email || "Municipal team member",
      userId: req.user.id, isDemo: false,
    };
  }
  // Legacy anonymous/demo cookies intentionally confer no access.
  return null;
}

export const municipalityView = (org: typeof municipalities.$inferSelect) =>
  GetMunicipalityResponse.parse({ ...org, updatedAt: org.updatedAt.toISOString() });

export function workspaceView(context: WorkspaceContext | null, req: Request) {
  return GetWorkspaceResponse.parse({
    municipality: context ? municipalityView(context.organization) : null,
    role: context?.role ?? null,
    isDemo: context?.isDemo ?? false,
    userName: context?.actor ?? req.user?.firstName ?? "Municipal team member",
    needsOnboarding: !context,
    aiEnabled: !!context && !context.isDemo && !!process.env.AI_INTEGRATIONS_OPENAI_BASE_URL && !!process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
    documentUploadsEnabled: !!context && !context.isDemo && !!process.env.PRIVATE_OBJECT_DIR,
  });
}
export async function requireWorkspace(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const context = await resolveWorkspace(req);
  if (!context) fail(req.isAuthenticated() ? 409 : 401, req.isAuthenticated() ? "Create or join a municipality to continue." : "Sign in to open your municipal workspace.");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && !req.get("x-municipality-id")) {
    fail(428, "The municipality selection is missing. Reload your workspace before making changes.");
  }
  req.workspace = context;
  next();
}
export function context(req: Request): WorkspaceContext {
  if (!req.workspace) fail(401, "A municipal workspace is required.");
  return req.workspace;
}
export function requireAdmin(req: Request): WorkspaceContext {
  const current = context(req);
  if (current.role !== "Admin") fail(403, "Only a municipality administrator can make this change.");
  return current;
}
export function requireRealAccount(req: Request): void {
  if (!req.isAuthenticated() || context(req).isDemo) fail(401, "Sign in and create or join a real municipality to use this feature.");
}
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function audit(tx: Transaction, ctx: WorkspaceContext, action: string, entityType: string, entityId: string): Promise<void> {
  await tx.insert(activity).values({ organizationId: ctx.organizationId, actor: ctx.actor, actorId: ctx.userId, action, entityType, entityId });
}
