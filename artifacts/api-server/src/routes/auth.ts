import {
  GetCurrentAuthUserResponse, RegisterAccountBody, RegisterAccountResponse,
  SignInAccountBody, SignInAccountResponse, RecoverAccountBody, RecoverAccountResponse,
  GetAccountSecurityResponse, SetAccountPasswordBody, SetAccountPasswordResponse,
  RotateAccountRecoveryCodeBody, RotateAccountRecoveryCodeResponse,
} from '@workspace/api-zod';
import { db, passwordCredentials } from '@workspace/db';
import { eq } from 'drizzle-orm';
import { Router, type IRouter, type Request, type Response } from 'express';
import { clearSession, getSessionId, SESSION_COOKIE, SESSION_TTL } from '../lib/auth';
import { getSafeReturnTo } from '../lib/auth-return-path';
import { ACTIVE_ORG_COOKIE, CSRF_COOKIE, DEMO_COOKIE, cookieOptions, csrfProtection, setCsrf } from '../lib/security';
import { clearAuthChallenge, issueAuthChallenge, limitAccountAttempt, protectAccountMutation } from '../lib/account-security';
import { fail } from '../lib/errors';
import { normalizeLoginEmail, registerLocalAccount, signInLocalAccount, recoverLocalAccount, setLocalAccountPassword, rotateLocalRecoveryCode } from '../lib/local-accounts';

const router: IRouter = Router();

function normalizedBody(req: Request) {
  return { ...req.body, ...(typeof req.body?.email === 'string' ? { email: normalizeLoginEmail(req.body.email) } : {}) };
}

function setSessionCookie(res: Response, sid: string): void {
  res.clearCookie(SESSION_COOKIE, { ...cookieOptions, sameSite: 'none', partitioned: true });
  res.cookie(SESSION_COOKIE, sid, { ...cookieOptions, maxAge: SESSION_TTL });
  setCsrf(res, sid);
  clearAuthChallenge(res);
}

function clearBrowserAuth(res: Response): void {
  for (const name of [SESSION_COOKIE, ACTIVE_ORG_COOKIE, CSRF_COOKIE, DEMO_COOKIE, 'code_verifier', 'nonce', 'state', 'return_to']) {
    res.clearCookie(name, cookieOptions);
    res.clearCookie(name, { ...cookieOptions, sameSite: 'none', partitioned: true });
  }
  clearAuthChallenge(res);
}

router.get('/auth/challenge', issueAuthChallenge);
router.get('/auth/user', (req, res) => {
  if (req.isAuthenticated() && typeof req.cookies?.sid === 'string') setCsrf(res, req.cookies.sid);
  res.json(GetCurrentAuthUserResponse.parse({ user: req.isAuthenticated() ? req.user : null }));
});

router.post('/auth/register', protectAccountMutation, async (req, res) => {
  if (req.isAuthenticated()) fail(409, 'Sign out before creating another account.');
  const input = RegisterAccountBody.parse(normalizedBody(req));
  await limitAccountAttempt(req, res, 'register', input.email);
  const result = await registerLocalAccount(input);
  res.status(201).json(RegisterAccountResponse.parse(result));
});

router.post('/auth/sign-in', protectAccountMutation, async (req, res) => {
  const input = SignInAccountBody.parse(normalizedBody(req));
  await limitAccountAttempt(req, res, 'sign-in', input.email);
  const result = await signInLocalAccount(input.email, input.password);
  await clearSession(res, getSessionId(req));
  res.clearCookie(ACTIVE_ORG_COOKIE, cookieOptions);
  res.clearCookie(DEMO_COOKIE, cookieOptions);
  setSessionCookie(res, result.sid);
  res.json(SignInAccountResponse.parse({ user: result.user }));
});

router.post('/auth/sign-out', protectAccountMutation, async (req, res) => {
  await clearSession(res, getSessionId(req));
  clearBrowserAuth(res);
  res.json({ success: true });
});

router.post('/auth/recover', protectAccountMutation, async (req, res) => {
  const input = RecoverAccountBody.parse(normalizedBody(req));
  await limitAccountAttempt(req, res, 'recover', input.email);
  const result = await recoverLocalAccount(input.email, input.recoveryCode, input.newPassword);
  // Recovery never silently signs in. The replacement recovery code must first
  // be saved; the next credential sign-in creates a fresh session.
  await clearSession(res, getSessionId(req));
  clearBrowserAuth(res);
  res.json(RecoverAccountResponse.parse(result));
});

router.get('/auth/account', async (req, res) => {
  if (!req.isAuthenticated()) fail(401, 'Sign in to manage your account.');
  const [credential] = await db.select({ email: passwordCredentials.loginEmail })
    .from(passwordCredentials).where(eq(passwordCredentials.userId, req.user.id));
  res.json(GetAccountSecurityResponse.parse({
    email: credential?.email ?? req.user.email, passwordEnabled: !!credential,
  }));
});

router.post('/auth/account/password', csrfProtection, async (req, res) => {
  if (!req.isAuthenticated()) fail(401, 'Sign in to manage your account.');
  const input = SetAccountPasswordBody.parse(normalizedBody(req));
  await limitAccountAttempt(req, res, 'password', req.user.id);
  const { sid, ...result } = await setLocalAccountPassword(req.user.id, input);
  setSessionCookie(res, sid);
  res.json(SetAccountPasswordResponse.parse(result));
});

router.post('/auth/account/recovery-code', csrfProtection, async (req, res) => {
  if (!req.isAuthenticated()) fail(401, 'Sign in to manage your account.');
  const input = RotateAccountRecoveryCodeBody.parse(req.body);
  await limitAccountAttempt(req, res, 'recovery-code', req.user.id);
  res.json(RotateAccountRecoveryCodeResponse.parse(await rotateLocalRecoveryCode(req.user.id, input.currentPassword)));
});

// Keep old bookmarked URLs useful without sending anyone to Replit or
// changing authentication through a cross-site GET.
router.get('/login', (req, res) => {
  res.redirect(`/sign-in?returnTo=${encodeURIComponent(getSafeReturnTo(req.query.returnTo))}`);
});
router.get('/callback', (_req, res) => {
  for (const name of ['code_verifier', 'nonce', 'state', 'return_to']) res.clearCookie(name, cookieOptions);
  res.redirect('/sign-in');
});
router.get('/logout', (_req, res) => { res.redirect('/sign-in?action=sign-out'); });

export default router;
