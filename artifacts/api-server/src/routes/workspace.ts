import { randomBytes } from "node:crypto";
import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { and, eq, isNull, gt, asc } from "drizzle-orm";
import { db, municipalities, members, invitations, usersTable, tasks } from "@workspace/db";
import { CreateMunicipalityBody, UpdateMunicipalityBody, SwitchWorkspaceBody, CreateInvitationBody, JoinMunicipalityBody, UpdateMemberBody } from "@workspace/api-zod";
import { requireWorkspace, resolveWorkspace, workspaceView, context, municipalityView, requireAdmin, requireRealAccount, audit } from "../lib/workspace";
import { ACTIVE_ORG_COOKIE, DEMO_COOKIE, cookieOptions, setCsrf, hashToken } from "../lib/security";
import { fail, safeUrl, usStates, textId } from "../lib/errors";
import { cancelPending } from "../lib/reminders/store";

const router: IRouter = Router();
const workspaceCreationLimit = rateLimit({ windowMs: 3600000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many workspace creations. Please try again later." } });

router.get("/workspace", async (req, res) => {
  res.clearCookie(DEMO_COOKIE, cookieOptions);
  res.clearCookie(DEMO_COOKIE, { ...cookieOptions, sameSite: "none", partitioned: true });
  if (!req.isAuthenticated()) fail(401, "Sign in to open your municipal workspace.");
  if (typeof req.cookies?.sid === "string") setCsrf(res, req.cookies.sid);
  res.json(workspaceView(await resolveWorkspace(req), req));
});

function validateProfile(input: z.infer<typeof CreateMunicipalityBody>): void {
  if (!usStates.has(input.state)) fail(400, "Choose a valid U.S. state or territory.");
  if (!input.name.trim()) fail(400, "Municipality name is required.");
  if (input.contactEmail && !z.string().email().safeParse(input.contactEmail).success) fail(400, "Enter a valid contact email.");
  if (input.uei && !/^[A-Z0-9]{12}$/i.test(input.uei)) fail(400, "Enter a 12-character UEI, or leave it blank if it is not recorded.");
  safeUrl(input.website);
}

router.post("/municipalities", workspaceCreationLimit, async (req, res) => {
  if (!req.isAuthenticated()) fail(401, "Sign in to create a real municipal workspace.");
  const input = CreateMunicipalityBody.parse(req.body);
  validateProfile(input);
  const userId = req.user.id;
  const org = await db.transaction(async (tx) => {
    const [created] = await tx.insert(municipalities).values({ ...input, name: input.name.trim(), isDemo: false }).returning();
    await tx.insert(members).values({ organizationId: created.id, userId, role: "Admin" });
    await audit(tx, { organization: created, organizationId: created.id, userId, role: "Admin", actor: req.user?.firstName || "Administrator", isDemo: false }, "Created municipal workspace", "municipality", created.id);
    return created;
  });
  res.cookie(ACTIVE_ORG_COOKIE, org.id, { ...cookieOptions, maxAge: 7 * 86400000 });
  res.status(201).json(municipalityView(org));
});

router.post("/invitations/join", async (req, res) => {
  if (!req.isAuthenticated()) fail(401, "Sign in before joining a municipality.");
  const { code } = JoinMunicipalityBody.parse(req.body);
  const userId = req.user.id;
  const orgId = await db.transaction(async (tx) => {
    const [invite] = await tx.select().from(invitations).where(and(eq(invitations.tokenHash, hashToken(code.trim())), gt(invitations.expiresAt, new Date()), isNull(invitations.usedAt))).for("update");
    if (!invite) fail(400, "This invitation is invalid, expired, or already used.");
    const [existing] = await tx.select().from(members).where(and(eq(members.organizationId, invite.organizationId), eq(members.userId, userId)));
    if (existing) fail(409, "You already belong to this municipality.");
    const [org] = await tx.select().from(municipalities).where(and(eq(municipalities.id, invite.organizationId), eq(municipalities.isDemo, false)));
    if (!org) fail(404, "Municipality not found.");
    await tx.insert(members).values({ userId, organizationId: invite.organizationId, role: invite.role });
    await tx.update(invitations).set({ usedAt: new Date() }).where(eq(invitations.id, invite.id));
    await audit(tx, { organization: org, organizationId: org.id, actor: req.user?.firstName || "Team member", userId, role: invite.role, isDemo: false }, "Joined municipality using a single-use invitation", "member", userId);
    return org.id;
  });
  res.cookie(ACTIVE_ORG_COOKIE, orgId, { ...cookieOptions, maxAge: 7 * 86400000 });
  res.json({ success: true, municipalityId: orgId });
});

router.get("/municipalities", async (req, res) => {
  if (!req.isAuthenticated()) {
    fail(401, "Sign in to view your municipalities.");
  }
  const rows = await db.select({ id: municipalities.id, name: municipalities.name, role: members.role }).from(members)
    .innerJoin(municipalities, eq(municipalities.id, members.organizationId))
    .where(and(eq(members.userId, req.user.id), eq(municipalities.isDemo, false))).orderBy(asc(municipalities.name));
  res.json(rows);
});

router.post("/workspace/switch", async (req, res) => {
  if (!req.isAuthenticated()) fail(401, "Sign in to switch municipal workspaces.");
  const { municipalityId } = SwitchWorkspaceBody.parse(req.body);
  z.string().uuid().parse(municipalityId);
  const [member] = await db.select().from(members).where(and(eq(members.userId, req.user.id), eq(members.organizationId, municipalityId)));
  if (!member) fail(404, "Municipality not found.");
  res.cookie(ACTIVE_ORG_COOKIE, municipalityId, { ...cookieOptions, maxAge: 7 * 86400000 });
  req.cookies[ACTIVE_ORG_COOKIE] = municipalityId;
  res.json(workspaceView(await resolveWorkspace(req, municipalityId), req));
});

router.get("/municipality", requireWorkspace, (req, res) => { res.json(municipalityView(context(req).organization)); });
router.put("/municipality", requireWorkspace, async (req, res) => {
  const current = requireAdmin(req);
  const input = UpdateMunicipalityBody.parse(req.body);
  validateProfile(input);
  const org = await db.transaction(async (tx) => {
    const [row] = await tx.update(municipalities).set({ ...input, name: input.name.trim(), updatedAt: new Date() }).where(eq(municipalities.id, current.organizationId)).returning();
    await audit(tx, current, "Updated municipal profile and reusable application information", "municipality", row.id);
    return row;
  });
  res.json(municipalityView(org));
});
router.get("/members", requireWorkspace, async (req, res) => {
  const current = context(req);
  const rows = await db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, email: usersTable.email, role: members.role }).from(members)
    .innerJoin(usersTable, eq(usersTable.id, members.userId)).where(eq(members.organizationId, current.organizationId));
  res.json(rows.map((row) => ({ id: row.id, name: [row.firstName, row.lastName].filter(Boolean).join(" ") || row.email || "Team member", email: row.email, role: row.role })));
});
router.post("/invitations", requireWorkspace, async (req, res) => {
  const current = requireAdmin(req); requireRealAccount(req);
  const { role } = CreateInvitationBody.parse(req.body);
  const code = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 86400000);
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(invitations).values({ organizationId: current.organizationId, role, tokenHash: hashToken(code), createdBy: current.userId!, expiresAt }).returning();
    await audit(tx, current, `Created a single-use ${role} invitation`, "invitation", row.id);
  });
  res.status(201).json({ code, expiresAt: expiresAt.toISOString(), role });
});
router.patch("/members/:id", requireWorkspace, async (req, res) => {
  const current = requireAdmin(req); requireRealAccount(req);
  const id = textId(req);
  const { role } = UpdateMemberBody.parse(req.body);
  await db.transaction(async (tx) => {
    await tx.select().from(municipalities).where(eq(municipalities.id, current.organizationId)).for("update");
    const all = await tx.select().from(members).where(eq(members.organizationId, current.organizationId));
    const member = all.find((m) => m.userId === id);
    if (!member) fail(404, "Member not found.");
    if (role === "Member" && member.role === "Admin" && all.filter((m) => m.role === "Admin").length <= 1) fail(409, "A municipality must retain at least one administrator.");
    await tx.update(members).set({ role }).where(and(eq(members.organizationId, current.organizationId), eq(members.userId, id)));
    await audit(tx, current, `Changed team member role to ${role}`, "member", id);
  });
  res.json({ success: true });
});
router.delete("/members/:id", requireWorkspace, async (req, res) => {
  const current = requireAdmin(req); requireRealAccount(req);
  const id = textId(req);
  await db.transaction(async (tx) => {
    await tx.select().from(municipalities).where(eq(municipalities.id, current.organizationId)).for("update");
    const all = await tx.select().from(members).where(eq(members.organizationId, current.organizationId));
    const member = all.find((m) => m.userId === id);
    if (!member) fail(404, "Member not found.");
    if (member.role === "Admin" && all.filter((m) => m.role === "Admin").length <= 1) fail(409, "A municipality must retain at least one administrator.");
    await cancelPending(tx, current.organizationId, "Municipality membership removed.", { userId: id });
    await tx.update(tasks).set({ assigneeUserId: null }).where(and(eq(tasks.organizationId, current.organizationId), eq(tasks.assigneeUserId, id)));
    await tx.delete(members).where(and(eq(members.organizationId, current.organizationId), eq(members.userId, id)));
    await audit(tx, current, "Removed team member access", "member", id);
  });
  res.json({ success: true });
});
export default router;
