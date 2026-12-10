import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import { authRateLimits, db } from '@workspace/db';
import { sql } from 'drizzle-orm';
import { cookieOptions } from './security';
import { HttpError } from './errors';

const CHALLENGE_COOKIE = '__Host-mg_auth';
const CHALLENGE_TTL = 30 * 60 * 1000;
const nonceValid = (nonce: unknown): nonce is string => {
  if (typeof nonce !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(nonce)) return false;
  const age = Date.now() - Number(nonce.split('.')[0]);
  return age >= 0 && age < CHALLENGE_TTL;
};

function challengeToken(nonce: string): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new HttpError(503, 'Account sign-in is not configured. Please contact the app owner.');
  return createHmac('sha256', secret).update(`municipal-account-csrf:${nonce}`).digest('hex');
}

export function assertAccountOrigin(req: Request): void {
  const origin = req.get('origin');
  const host = req.get('x-forwarded-host')?.split(',')[0]?.trim() || req.get('host');
  if (req.get('sec-fetch-site') === 'cross-site') throw new HttpError(403, 'Cross-site account requests are not allowed.');
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.host !== host) throw new Error();
    } catch {
      throw new HttpError(403, 'Cross-site account requests are not allowed.');
    }
  }
}

export function issueAuthChallenge(req: Request, res: Response): void {
  assertAccountOrigin(req);
  const stored = req.cookies?.[CHALLENGE_COOKIE];
  const nonce = nonceValid(stored) ? stored : `${Date.now()}.${randomBytes(32).toString('hex')}`;
  const token = challengeToken(nonce);
  // __Host- prevents a less-trusted subdomain from planting this cookie.
  if (nonce !== stored) res.cookie(CHALLENGE_COOKIE, nonce, { ...cookieOptions, maxAge: CHALLENGE_TTL });
  res.json({ csrfToken: token });
}

export function protectAccountMutation(req: Request, _res: Response, next: NextFunction): void {
  assertAccountOrigin(req);
  const nonce = req.cookies?.[CHALLENGE_COOKIE];
  const supplied = req.get('x-auth-csrf-token');
  if (!req.is('application/json') || !nonceValid(nonce) || !supplied || !/^[a-f0-9]{64}$/.test(supplied)) {
    throw new HttpError(403, 'Could not confirm this browser session. Try again, or open sign-in in a new tab if browser cookies are blocked.');
  }
  if (!timingSafeEqual(Buffer.from(challengeToken(nonce), 'hex'), Buffer.from(supplied, 'hex'))) {
    throw new HttpError(403, 'This sign-in security token has expired. Please try again.');
  }
  next();
}

export function clearAuthChallenge(res: Response): void {
  res.clearCookie(CHALLENGE_COOKIE, cookieOptions);
}

async function consumeCounter(key: string, limit: number, windowMs: number, res: Response): Promise<void> {
  const now = new Date();
  const resetAt = new Date(Date.now() + windowMs);
  const [row] = await db.insert(authRateLimits).values({
    key: createHash('sha256').update(key).digest('hex'), attempts: 1, resetAt,
  }).onConflictDoUpdate({
    target: authRateLimits.key,
    set: {
      attempts: sql`CASE WHEN ${authRateLimits.resetAt} <= ${now} THEN 1 ELSE ${authRateLimits.attempts} + 1 END`,
      resetAt: sql`CASE WHEN ${authRateLimits.resetAt} <= ${now} THEN ${resetAt} ELSE ${authRateLimits.resetAt} END`,
    },
  }).returning();
  if (row!.attempts > limit) {
    const seconds = Math.max(1, Math.ceil((row!.resetAt.getTime() - Date.now()) / 1000));
    res.setHeader('Retry-After', seconds);
    throw new HttpError(429, `Too many account attempts. Please try again in ${Math.ceil(seconds / 60)} minute(s).`);
  }
}

export async function limitAccountAttempt(req: Request, res: Response, action: string, email: string): Promise<void> {
  const ip = ipKeyGenerator(req.ip || req.socket.remoteAddress || 'unknown');
  await consumeCounter(`account:ip:${ip}`, 120, 15 * 60 * 1000, res);
  if (action === 'register') await consumeCounter(`account:register:${ip}`, 10, 60 * 60 * 1000, res);
  await consumeCounter(`account:${action}:${ip}:${email}`, 10, 15 * 60 * 1000, res);
  await consumeCounter(`account:${action}:email:${email}`, 40, 60 * 60 * 1000, res);
}
