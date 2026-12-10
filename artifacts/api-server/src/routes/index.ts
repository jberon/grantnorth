import { Router, type IRouter } from "express";
import healthRouter from "./health";
import workspaceRouter from "./workspace";
import projectRouter from "./projects";
import grantsRouter from "./grants";
import dashboardRouter from "./dashboard";
import { requireWorkspace } from "../lib/workspace";
import pipelineRouter from "./pipeline";
import matchingRouter from "./matching";
import applicationsRouter from "./applications";
import documentsRouter from "./documents";
import awardsRouter from "./awards";
import awardRecordsRouter from "./award-records";
import tasksRouter from "./tasks";
import aiDraftsRouter from "./ai-drafts";
import remindersRouter from "./reminders";

const router: IRouter = Router();

router.use(healthRouter);
router.use(workspaceRouter);
router.use(requireWorkspace);
router.use(remindersRouter);
router.use(projectRouter);
router.use(grantsRouter);
router.use(dashboardRouter);
router.use(pipelineRouter);
router.use(matchingRouter);
router.use(applicationsRouter);
router.use(documentsRouter);
router.use(awardsRouter);
router.use(awardRecordsRouter);
router.use(tasksRouter);
router.use(aiDraftsRouter);

export default router;
