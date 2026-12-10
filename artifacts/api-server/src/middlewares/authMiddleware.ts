import type { AuthUser } from '@workspace/api-zod';
import { type NextFunction, type Request, type Response } from 'express';
import * as oidc from 'openid-client';
import { db, passwordCredentials, sessionsTable, usersTable } from '@workspace/db';
import { eq } from 'drizzle-orm';
import { HttpError } from '../lib/errors';
import { accountUser } from '../lib/local-accounts';

import {
  clearSession,
  getOidcConfig,
  getSession,
  getSessionId,
  SESSION_TTL,
  type SessionData,
} from '../lib/auth';

declare global {
  namespace Express {
    interface User extends AuthUser {}

    interface Request {
      isAuthenticated(): this is AuthedRequest;

      user?: User | undefined;
    }

    export interface AuthedRequest {
      user: User;
    }
  }
}

async function refreshIfExpired(
  sid: string,
  session: SessionData,
): Promise<SessionData | null> {
  const now = Math.floor(Date.now() / 1000);
  if (!session.expires_at || now <= session.expires_at) return session;

  // A database lock also protects rotated refresh tokens across server replicas.
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(sessionsTable).where(eq(sessionsTable.sid, sid)).for('update');
    if (!row || row.expire < new Date()) return null;
    const current = row.sess as unknown as SessionData;
    const checkedAt = Math.floor(Date.now() / 1000);
    if (!current.expires_at || current.expires_at > checkedAt) return current;
    if (!current.refresh_token) return null;
    try {
      const config = await getOidcConfig();
      const tokens = await oidc.refreshTokenGrant(config, current.refresh_token);
      const refreshed = {
        ...current, access_token: tokens.access_token,
        refresh_token: tokens.refresh_token ?? current.refresh_token,
        expires_at: tokens.expiresIn() ? checkedAt + tokens.expiresIn()! : tokens.claims()?.exp ?? current.expires_at,
      };
      await tx.update(sessionsTable).set({ sess: refreshed as unknown as Record<string, unknown>, expire: new Date(Date.now() + SESSION_TTL) }).where(eq(sessionsTable.sid, sid));
      return refreshed;
    } catch (error) {
      const providerCode = error && typeof error === 'object' && 'error' in error ? error.error : undefined;
      if (providerCode === 'invalid_grant' || providerCode === 'invalid_token') return null;
      // An upstream outage is not proof that the user's session was revoked.
      throw new HttpError(503, 'The sign-in service is temporarily unavailable. Your session has not been discarded. Try again shortly.');
    }
  });
}

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  req.isAuthenticated = function (this: Request) {
    return this.user != null;
  } as Request['isAuthenticated'];

  // Signing in or clearing a session must not depend on refreshing an old one.
  // In particular, a provider outage must never prevent local sign-out.
  if ((req.method === 'GET' && ['/api/login', '/api/callback', '/api/logout', '/api/auth/challenge'].includes(req.path)) ||
      (req.method === 'POST' && ['/api/auth/sign-in', '/api/auth/sign-out', '/api/auth/recover'].includes(req.path))) {
    next();
    return;
  }

  const sid = getSessionId(req);
  if (!sid) {
    next();
    return;
  }

  const session = await getSession(sid);
  if (!session?.user?.id) {
    await clearSession(res, sid);
    next();
    return;
  }

  const [identity] = await db.select({ user: usersTable, credentialVersion: passwordCredentials.version })
    .from(usersTable).leftJoin(passwordCredentials, eq(passwordCredentials.userId, usersTable.id))
    .where(eq(usersTable.id, session.user.id));
  if (!identity || (session.authMethod === 'password'
    ? !identity.credentialVersion || session.passwordVersion !== identity.credentialVersion
    : identity.credentialVersion !== null)) {
    await clearSession(res, sid);
    next();
    return;
  }
  // Local accounts never contact Replit. Existing, unconverted sessions retain
  // their original verification only long enough to enroll a local password.
  const refreshed = session.authMethod === 'password' ? session : await refreshIfExpired(sid, session);
  if (!refreshed) {
    await clearSession(res, sid);
    next();
    return;
  }

  req.user = accountUser(identity.user, identity.credentialVersion !== null);
  next();
}
