import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { HttpError } from "./errors";

export const DEMO_COOKIE = "mg_demo";
export const CSRF_COOKIE = "mg_csrf";
export const ACTIVE_ORG_COOKIE = "mg_org";
export const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const csrfFor = (token: string) => createHmac("sha256", token).update("municipal-grant-csrf-v1").digest("hex");

export function setCsrf(res: Response, sessionToken: string): void {
  // Retire the old partitioned cookie so it cannot shadow this session's token.
  res.clearCookie(CSRF_COOKIE, { ...cookieOptions, sameSite: "none", partitioned: true, httpOnly: false });
  res.cookie(CSRF_COOKIE, csrfFor(sessionToken), { ...cookieOptions, httpOnly: false, maxAge: 7 * 86400000 });
}

export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) { next(); return; }
  if (!req.isAuthenticated()) { next(new HttpError(401, "Sign in to make changes.")); return; }
  const origin = req.get("origin");
  const forwarded = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || req.get("host");
  if (origin) {
    try {
      if (new URL(origin).host !== host) throw new Error();
    } catch { next(new HttpError(403, "Cross-site requests are not allowed.")); return; }
  }
  const session = req.cookies?.sid;
  const supplied = req.get("x-csrf-token");
  if (typeof session !== "string" || typeof supplied !== "string") {
    next(new HttpError(403, "Reload the workspace before making changes.")); return;
  }
  const expected = csrfFor(session);
  // Character counts are not byte counts: a 64-character non-ASCII header
  // must fail closed, rather than make timingSafeEqual throw a server error.
  if (!/^[a-f0-9]{64}$/.test(supplied) || !timingSafeEqual(Buffer.from(supplied, "hex"), Buffer.from(expected, "hex"))) {
    next(new HttpError(403, "Your security token has expired. Reload the workspace.")); return;
  }
  next();
}
