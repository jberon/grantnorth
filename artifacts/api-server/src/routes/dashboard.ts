import { Router, type IRouter } from "express";
import { and, eq, desc } from "drizzle-orm";
import { db, pipeline, projects, awards, tasks, applications, activity, pipelineStages } from "@workspace/db";
import { GetDashboardResponse } from "@workspace/api-zod";
import { context } from "../lib/workspace";
import { projectView } from "./projects";
import { activityView, pipelineView, taskView } from "../lib/views";
import { today, statusChecked } from "../lib/grants-gov";
import { localDate, validTimezone } from "../lib/reminders/calendar";

const router: IRouter = Router();
router.get("/activity", async (req, res) => {
  const ctx = context(req);
  const rows = await db.select().from(activity).where(eq(activity.organizationId, ctx.organizationId)).orderBy(desc(activity.createdAt)).limit(50);
  res.json(activityView(rows));
});
router.get("/dashboard", async (req, res) => {
  const ctx = context(req);
  const [saved, projectRows, awardRows, taskRows, appRows, events] = await Promise.all([
    db.select().from(pipeline).where(eq(pipeline.organizationId, ctx.organizationId)),
    db.select().from(projects).where(eq(projects.organizationId, ctx.organizationId)).orderBy(desc(projects.updatedAt)),
    db.select().from(awards).where(eq(awards.organizationId, ctx.organizationId)),
    db.select().from(tasks).where(and(eq(tasks.organizationId, ctx.organizationId), eq(tasks.status, "Pending"))),
    db.select().from(applications).where(eq(applications.organizationId, ctx.organizationId)),
    db.select().from(activity).where(eq(activity.organizationId, ctx.organizationId)).orderBy(desc(activity.createdAt)).limit(6),
  ]);
  const active = new Set(saved.filter((row) => !["Submitted", "Awarded", "Declined", "Closed"].includes(row.stage)).map((row) => row.id));

  const timezone = ctx.organization.reminderTimezone;
  const currentDay = timezone && validTimezone(timezone) ? localDate(new Date(), timezone) : today();
  const upcoming = saved.filter((row) => row.dueDate && row.dueDate >= currentDay && !["Submitted", "Awarded", "Declined", "Closed"].includes(row.stage)).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 6);
  res.json(GetDashboardResponse.parse({
    openOpportunities: saved.filter((row) => statusChecked(row.snapshot.status, row.snapshot.deadline) === "Open").length,
    savedGrants: saved.length, activeApplications: appRows.filter((row) => active.has(row.pipelineId)).length,
    applicationCount: appRows.length,
    awardedFunding: Math.round(awardRows.reduce((sum, row) => sum + Number(row.amount), 0) * 100) / 100,
    pendingTasks: taskRows.length, projectCount: projectRows.length,
    upcomingDeadlines: await Promise.all(upcoming.map((row) => pipelineView(row, ctx))),
    stages: pipelineStages.map((stage) => ({ stage, count: saved.filter((row) => row.stage === stage).length })),
    recentActivity: activityView(events),
    tasks: await Promise.all(taskRows.sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")).slice(0, 5).map(taskView)),
    projects: await Promise.all(projectRows.slice(0, 5).map((row) => projectView(row, ctx.isDemo))),
    isDemo: ctx.isDemo,
  }));
});
export default router;
