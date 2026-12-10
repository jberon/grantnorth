import { db, grantsCache, sessionsTable, invitations, aiRequests, authRateLimits } from "@workspace/db";
import { lt } from "drizzle-orm";
import { logger } from "./logger";

let running = false;
async function maintain() {
  if (running) return;
  running = true;
  try {
    await db.transaction(async (tx) => {
      // Legacy demo tenants are inaccessible, not converted or bulk-deleted.
      await tx.delete(grantsCache).where(lt(grantsCache.fetchedAt, new Date(Date.now() - 86400000)));
      await tx.delete(sessionsTable).where(lt(sessionsTable.expire, new Date()));
      await tx.delete(authRateLimits).where(lt(authRateLimits.resetAt, new Date()));
      await tx.delete(invitations).where(lt(invitations.expiresAt, new Date()));
      await tx.delete(aiRequests).where(lt(aiRequests.createdAt, new Date(Date.now() - 30 * 86400000)));
    });
  } catch (error) {
    logger.error({ errorName: error instanceof Error ? error.name : "UnknownError" }, "Scheduled cleanup failed; it will retry");
  } finally { running = false; }
}
export function startMaintenance() {
  void maintain();
  setInterval(() => { void maintain(); }, 3600000).unref();
}
