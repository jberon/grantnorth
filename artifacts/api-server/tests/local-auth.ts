/**
 * Development-only auth regression checks. Normal accounts are registered
 * through the real API, not injected sessions. The single legacy fixture
 * exists only to prove migration cannot steal or replace an old identity.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { db, pool, usersTable, passwordCredentials, sessionsTable, municipalities, authRateLimits } from '@workspace/db';
import { PreviewBrowser } from '../../../scripts/test-http.mjs';
import { hashPassword, verifyPassword, createRecoveryCode, hashRecoveryCode, verifyRecoveryCode } from '../src/lib/passwords';

if (!process.env.REPLIT_DEV_DOMAIN?.endsWith('.replit.dev') || process.env.NODE_ENV === 'production') throw new Error('Development preview only.');
let checks = 0;
const ok = (value: unknown, message: string) => { assert.ok(value, message); checks++; };
const status = (response: { status: number }, expected: number, message: string) => { assert.equal(response.status, expected, message); checks++; };
const tag = randomUUID();
const emails = [`auth-check-${tag}@example.org`, `other-auth-${tag}@example.org`, `legacy-auth-${tag}@example.org`];
const userIds: string[] = [];
const orgIds: string[] = [];
const password = `Account-check-${randomBytes(18).toString('hex')}`;
const nextPassword = `Reset-check-${randomBytes(18).toString('hex')}`;
const thirdPassword = `Changed-check-${randomBytes(18).toString('hex')}`;
const newOrg = (name: string) => ({ name, state: 'NC', county: '', population: 0, contactName: 'Auth verification', contactEmail: '', contactPhone: '', address: '', website: '', priorities: [], applicationInfo: '', uei: '' });
const post = (browser: PreviewBrowser, path: string, body?: unknown, extras = {}) => browser.request(path, { method: 'POST', body, ...extras });

try {
  const digest = await hashPassword(password);
  ok(digest.startsWith('scrypt$65536$8$2$') && !digest.includes(password), 'Memory-hard salted password storage');
  ok(await verifyPassword(password, digest) && !await verifyPassword('incorrect', digest), 'Correct and incorrect password verification');
  ok(!await verifyPassword(password, 'scrypt$9999999999$8$2$bad$bad'), 'Untrusted hash work factors are rejected');
  const rc = createRecoveryCode();
  ok(verifyRecoveryCode(rc.toLowerCase().replaceAll('-', ' '), hashRecoveryCode(rc)), 'Recovery codes accept harmless formatting');
  ok(!verifyRecoveryCode('wrong', hashRecoveryCode(rc)), 'Wrong recovery code is rejected');

  const a = new PreviewBrowser(), b = new PreviewBrowser(), secondSession = new PreviewBrowser();
  status(await a.request('/auth/account'), 401, 'Account security is private');
  status(await post(a, '/auth/register', { name: 'Verification only', email: emails[0], password }, { csrf: false }), 403, 'Registration requires browser CSRF');
  status(await post(a, '/auth/sign-in', { email: emails[0], password }, { origin: 'https://other.invalid' }), 403, 'Cross-origin sign-in is rejected');
  status(await post(a, '/auth/register', { name: 'Verification only', email: emails[0], password: 'short' }), 400, 'Short passwords are rejected');
  status(await post(a, '/auth/register', { name: 'Verification only', email: emails[0], password: 'aaaaaaaaaaaa' }), 400, 'Predictable passwords are rejected');

  const registered = await post(a, '/auth/register', { name: 'Auth Verification', email: emails[0]!.toUpperCase(), password });
  status(registered, 201, 'Real account registration');
  ok(registered.data.email === emails[0] && typeof registered.data.recoveryCode === 'string', 'Canonical email and one-time recovery code returned');
  const originalCode = registered.data.recoveryCode;
  ok((await a.request('/auth/user')).data.user === null, 'Registration waits for recovery-code acknowledgment before sign-in');
  status(await post(a, '/auth/register', { name: 'Must not replace', email: emails[0], password: nextPassword }), 409, 'Case-insensitive registration cannot claim an existing identity');
  status(await post(a, '/auth/sign-in', { email: emails[0], password: 'incorrect' }), 401, 'Incorrect credentials fail explicitly');
  const signedIn = await post(a, '/auth/sign-in', { email: emails[0], password });
  status(signedIn, 200, 'Password sign-in');
  const uid = signedIn.data.user.id;
  userIds.push(uid);
  ok(signedIn.data.user.hasPassword && !JSON.stringify(signedIn.data).includes('passwordHash'), 'Public profile never contains credentials');
  const sidCookie = signedIn.headers.getSetCookie().find((cookie: string) => cookie.startsWith(`sid=${a.cookies.get('sid')}`));
  ok(sidCookie?.includes('HttpOnly') && sidCookie.includes('Secure'), 'Session cookies remain HttpOnly and Secure');
  const credential = (await db.select().from(passwordCredentials).where(eq(passwordCredentials.userId, uid)))[0]!;
  ok(credential.passwordHash !== password && credential.recoveryHash === hashRecoveryCode(originalCode), 'Only password and recovery hashes are stored');
  const workspace = await a.request('/workspace');
  ok(workspace.data.needsOnboarding && workspace.data.municipality === null && !workspace.data.isDemo, 'No demo data or inherited workspace');
  const org = await post(a, '/municipalities', newOrg(`Auth verification ${tag}`));
  status(org, 201, 'Signed-in account creates its own private workspace');
  orgIds.push(org.data.id);
  const project = await post(a, '/projects', { title: `Persistence check ${tag}`, description: 'Temporary authentication verification record.', sector: 'Water', budget: 1000, fundingRequired: 800, matchAvailable: 200, location: '', timeline: '', status: 'Planning', startDate: null, endDate: null });
  status(project, 201, 'Real record saved under local account');

  status(await post(b, '/auth/register', { name: 'Other Verification', email: emails[1], password }), 201, 'Independent second account');
  const otherLogin = await post(b, '/auth/sign-in', { email: emails[1], password });
  status(otherLogin, 200, 'Second account signs in');
  userIds.push(otherLogin.data.user.id);
  status(await b.request(`/projects/${project.data.id}`, { workspaceId: org.data.id }), 403, 'Another account cannot access the first workspace');
  status(await post(secondSession, '/auth/sign-in', { email: emails[0], password }), 200, 'A second device session is supported');
  const oldSid = a.cookies.get('sid');
  status(await post(a, '/auth/account/password', { newPassword: thirdPassword }), 403, 'Changing a configured password requires the current password');
  status(await post(a, '/auth/account/password', { currentPassword: password, newPassword: thirdPassword }, { csrf: false }), 403, 'Account changes require session CSRF');

  const recovery = new PreviewBrowser();
  status(await post(recovery, '/auth/recover', { email: emails[0], recoveryCode: 'bad-code', newPassword: nextPassword }), 400, 'Incorrect recovery code fails');
  const reset = await post(recovery, '/auth/recover', { email: emails[0], recoveryCode: originalCode, newPassword: nextPassword });
  status(reset, 200, 'Recovery changes password and returns replacement code');
  ok(reset.data.recoveryCode !== originalCode && (await recovery.request('/auth/user')).data.user === null, 'Recovery code rotates without silently signing in');
  ok((await a.request('/auth/user')).data.user === null && (await secondSession.request('/auth/user')).data.user === null, 'Recovery revokes every old session');
  status(await post(recovery, '/auth/recover', { email: emails[0], recoveryCode: originalCode, newPassword: thirdPassword }), 400, 'Recovery code is single-use');
  status(await post(a, '/auth/sign-in', { email: emails[0], password }), 401, 'Old password is invalid after recovery');
  status(await post(a, '/auth/sign-in', { email: emails[0], password: nextPassword }), 200, 'New password signs in');
  ok(a.cookies.get('sid') !== oldSid, 'Session ID rotates after credential sign-in');
  await a.request('/workspace');
  const persisted = await a.request(`/projects/${project.data.id}`);
  ok(persisted.status === 200 && persisted.data.title === project.data.title, 'Saved records survive recovery without identity replacement');
  status(await post(secondSession, '/auth/sign-in', { email: emails[0], password: nextPassword }), 200, 'Additional device signs in before password change');
  const changed = await post(a, '/auth/account/password', { currentPassword: nextPassword, newPassword: thirdPassword });
  status(changed, 200, 'Authenticated password change');
  ok((await a.request('/auth/user')).data.user.id === uid && (await secondSession.request('/auth/user')).data.user === null, 'Current session is rotated; other sessions revoked');
  status(await post(recovery, '/auth/recover', { email: emails[0], recoveryCode: reset.data.recoveryCode, newPassword: nextPassword }), 400, 'Password change invalidates earlier recovery code');
  status(await post(a, '/auth/account/recovery-code', { currentPassword: 'incorrect' }), 403, 'Recovery-code replacement requires password');
  const rotated = await post(a, '/auth/account/recovery-code', { currentPassword: thirdPassword });
  status(rotated, 200, 'Recovery-code replacement works');
  status(await post(recovery, '/auth/recover', { email: emails[0], recoveryCode: changed.data.recoveryCode, newPassword: nextPassword }), 400, 'Replaced recovery code stops working');
  // Two simultaneous uses must result in exactly one committed password reset.
  const raceA = new PreviewBrowser(), raceB = new PreviewBrowser();
  const raced = await Promise.all([raceA, raceB].map((browser) => post(browser, '/auth/recover', {
    email: emails[0], recoveryCode: rotated.data.recoveryCode, newPassword: nextPassword,
  })));
  ok(raced.filter((r) => r.status === 200).length === 1 && raced.filter((r) => r.status === 400).length === 1, 'Concurrent recovery cannot consume a code twice');

  const legacyId = `legacy-auth-check-${tag}`, legacySid = randomBytes(32).toString('hex');
  userIds.push(legacyId);
  await db.insert(usersTable).values({ id: legacyId, email: emails[2]!.toUpperCase(), firstName: 'Legacy verification' });
  await db.insert(sessionsTable).values({ sid: legacySid, expire: new Date(Date.now() + 3600000), sess: {
    user: { id: legacyId, email: emails[2]!.toUpperCase(), firstName: 'Legacy verification', lastName: null, profileImageUrl: null },
    access_token: 'development-migration-fixture-only', expires_at: Math.floor(Date.now() / 1000) + 3600,
  } });
  const legacy = new PreviewBrowser(); legacy.cookies.set('sid', legacySid);
  ok((await legacy.request('/auth/user')).data.user.hasPassword === false, 'Existing session may enroll without changing identity');
  const legacyOrg = await post(legacy, '/municipalities', newOrg(`Legacy auth verification ${tag}`));
  status(legacyOrg, 201, 'Existing identity owns workspace before migration');
  orgIds.push(legacyOrg.data.id);
  status(await post(recovery, '/auth/register', { name: 'Cannot claim legacy', email: emails[2], password }), 409, 'Registration cannot hijack legacy identity through email');
  status(await post(legacy, '/auth/account/password', { newPassword: password }), 200, 'Proven legacy session enrolls a local password');
  ok((await legacy.request('/auth/user')).data.user.id === legacyId, 'Enrollment retains exact legacy user identity');
  ok((await legacy.request('/workspace')).data.municipality.id === legacyOrg.data.id, 'Enrollment retains existing workspace access');
  const staleLegacy = new PreviewBrowser(); staleLegacy.cookies.set('sid', legacySid);
  ok((await staleLegacy.request('/auth/user')).data.user === null, 'Old provider-backed session revoked after enrollment');

  const oldOtherSid = b.cookies.get('sid');
  status(await b.request('/logout'), 302, 'Legacy logout URL only shows confirmation');
  ok((await b.request('/auth/user')).data.user !== null, 'GET logout does not mutate authentication');
  status(await post(b, '/auth/sign-out', undefined, { csrf: false }), 403, 'Sign-out requires browser-bound CSRF');
  status(await post(b, '/auth/sign-out'), 200, 'Explicit local sign-out');
  const replay = new PreviewBrowser(); replay.cookies.set('sid', oldOtherSid);
  ok((await replay.request('/auth/user')).data.user === null, 'Signed-out session cannot be replayed');

  const limited = new PreviewBrowser();
  const limitedEmail = `limited-${tag}@example.org`;
  for (let i = 0; i < 10; i++) status(await post(limited, '/auth/recover', { email: limitedEmail, recoveryCode: 'bad', newPassword: password }), 400, 'Unknown recovery remains generic');
  const throttled = await post(limited, '/auth/recover', { email: limitedEmail, recoveryCode: 'bad', newPassword: password });
  ok(throttled.status === 429 && !!throttled.headers.get('retry-after'), 'Persistent account rate limit enforces cooldown');
  ok((await db.select().from(authRateLimits).limit(1)).length > 0, 'Rate limits survive individual server processes');
  console.log(`PASS: ${checks} local-account security, persistence, migration and recovery checks.`);
} finally {
  // Exact fixtures only: leave user-created accounts, tenants and counters alone.
  const found = await db.select({ id: usersTable.id }).from(usersTable)
    .where(sql`lower(${usersTable.email}) IN (${sql.join(emails.map((email) => sql`${email}`), sql`,`)})`);
  const ids = [...new Set([...userIds, ...found.map((u) => u.id)])];
  if (orgIds.length) await db.delete(municipalities).where(inArray(municipalities.id, orgIds));
  if (ids.length) {
    await db.delete(sessionsTable).where(sql`${sessionsTable.sess}->'user'->>'id' IN (${sql.join(ids.map((id) => sql`${id}`), sql`,`)})`);
    await db.delete(usersTable).where(inArray(usersTable.id, ids));
  }
  await pool.end();
}
