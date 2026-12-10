import { db, objectDeletionJobs, documents } from "@workspace/db";
import { eq, lte, asc, and, lt } from "drizzle-orm";
import { ObjectStorageService, ObjectNotFoundError } from "./objectStorage";
import type { Transaction } from "./workspace";
import { logger } from "./logger";

export const storage = new ObjectStorageService();
export const allowedDocuments: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "text/csv": [".csv"],
  "text/plain": [".txt", ".csv"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
};
export async function queueObjectDeletion(tx: Transaction, objectPath: string, delayMs = 0) {
  await tx.insert(objectDeletionJobs).values({ objectPath, nextAttemptAt: new Date(Date.now() + delayMs) }).onConflictDoNothing({ target: objectDeletionJobs.objectPath });
}
let cleaning = false;
export async function processObjectDeletions() {
  if (cleaning || !process.env.PRIVATE_OBJECT_DIR) return;
  cleaning = true;
  try {
    await db.delete(documents).where(and(eq(documents.ready, false), lt(documents.createdAt, new Date(Date.now() - 18 * 60000))));
    for (let i = 0; i < 12; i++) {
      const worked = await db.transaction(async (tx) => {
        const [job] = await tx.select().from(objectDeletionJobs).where(lte(objectDeletionJobs.nextAttemptAt, new Date())).orderBy(asc(objectDeletionJobs.nextAttemptAt)).limit(1).for("update", { skipLocked: true });
        if (!job) return false;
        try {
          const file = await storage.getObjectEntityFile(job.objectPath);
          await file.delete({ ignoreNotFound: true });
          await tx.delete(objectDeletionJobs).where(eq(objectDeletionJobs.id, job.id));
        } catch (error) {
          if (error instanceof ObjectNotFoundError) await tx.delete(objectDeletionJobs).where(eq(objectDeletionJobs.id, job.id));
          else {
            await tx.update(objectDeletionJobs).set({ attempts: job.attempts + 1, nextAttemptAt: new Date(Date.now() + Math.min(86400000, 60000 * 2 ** Math.min(job.attempts, 10))) }).where(eq(objectDeletionJobs.id, job.id));
            logger.warn({ attempts: job.attempts + 1, errorName: error instanceof Error ? error.name : "UnknownError" }, "Private object deletion deferred; durable retry scheduled");
          }
        }
        return true;
      });
      if (!worked) break;
    }
  } catch (error) {
    logger.error({ errorName: error instanceof Error ? error.name : "UnknownError" }, "Storage deletion worker could not run");
  } finally { cleaning = false; }
}
export function startObjectCleanup() {
  void processObjectDeletions();
  const timer = setInterval(() => { void processObjectDeletions(); }, 60000);
  timer.unref();
}
