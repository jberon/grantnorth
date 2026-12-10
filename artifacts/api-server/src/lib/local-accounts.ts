import type { AuthUser, AccountRegistration, AccountPasswordChange } from '@workspace/api-zod';
import { db, passwordCredentials, sessionsTable, usersTable, type User } from '@workspace/db';
import { and, eq, ne, sql } from 'drizzle-orm';
import { createSession } from './auth';
import { fail } from './errors';
import { createRecoveryCode, hashPassword, hashRecoveryCode, verifyPassword, verifyRecoveryCode } from './passwords';

export const normalizeLoginEmail = (email: string) => email.trim().toLowerCase();

export function accountUser(user: User, hasPassword: boolean): AuthUser {
  return {
    id: user.id, email: user.email, firstName: user.firstName,
    lastName: user.lastName, profileImageUrl: user.profileImageUrl, hasPassword,
  };
}

export async function registerLocalAccount(input: AccountRegistration) {
  const email = normalizeLoginEmail(input.email);
  const name = input.name.trim();
  if (!name) fail(400, 'Enter your full name.');
  const passwordHash = await hashPassword(input.password);
  const recoveryCode = createRecoveryCode();
  const [firstName, ...rest] = name.split(/\s+/);
  await db.transaction(async (tx) => {
    // Serialize case-insensitive identity creation. Never claim a pre-existing
    // identity merely because a visitor typed its email address.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${email}))`);
    const [existing] = await tx.select({ id: usersTable.id }).from(usersTable)
      .where(sql`lower(trim(${usersTable.email})) = ${email}`).limit(1);
    if (existing) fail(409, 'An account cannot be created with these details. Try signing in, using your recovery code, or contacting the app owner.');
    const [user] = await tx.insert(usersTable).values({ email, firstName: firstName!, lastName: rest.join(' ') || null }).returning();
    await tx.insert(passwordCredentials).values({
      userId: user!.id, loginEmail: email, passwordHash, recoveryHash: hashRecoveryCode(recoveryCode),
    });
  });
  return { email, recoveryCode };
}

export async function signInLocalAccount(emailInput: string, password: string) {
  const email = normalizeLoginEmail(emailInput);
  const [observed] = await db.select().from(passwordCredentials).where(eq(passwordCredentials.loginEmail, email));
  if (!await verifyPassword(password, observed?.passwordHash) || !observed) {
    fail(401, 'Email or password is incorrect.');
  }
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(passwordCredentials)
      .where(eq(passwordCredentials.userId, observed.userId)).for('share');
    // A concurrent reset must not permit an old password to establish a fresh session.
    if (!current || current.version !== observed.version || current.passwordHash !== observed.passwordHash) {
      fail(401, 'Email or password is incorrect.');
    }
    const [row] = await tx.select().from(usersTable).where(eq(usersTable.id, current.userId));
    if (!row) fail(401, 'Email or password is incorrect.');
    const user = accountUser(row, true);
    const sid = await createSession({ user, authMethod: 'password', passwordVersion: current.version }, tx);
    return { user, sid };
  });
}

export async function recoverLocalAccount(emailInput: string, code: string, password: string) {
  const email = normalizeLoginEmail(emailInput);
  const [observed] = await db.select().from(passwordCredentials).where(eq(passwordCredentials.loginEmail, email));
  if (!verifyRecoveryCode(code, observed?.recoveryHash) || !observed) fail(400, 'Email or recovery code is incorrect.');
  const passwordHash = await hashPassword(password);
  const recoveryCode = createRecoveryCode();
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(passwordCredentials)
      .where(eq(passwordCredentials.userId, observed.userId)).for('update');
    if (!current || !verifyRecoveryCode(code, current.recoveryHash)) fail(400, 'Email or recovery code is incorrect.');
    await tx.update(passwordCredentials).set({
      passwordHash, recoveryHash: hashRecoveryCode(recoveryCode), version: current.version + 1, updatedAt: new Date(),
    }).where(eq(passwordCredentials.userId, current.userId));
    await tx.delete(sessionsTable).where(sql`${sessionsTable.sess}->'user'->>'id' = ${current.userId}`);
  });
  return { email, recoveryCode };
}

export async function setLocalAccountPassword(userId: string, input: AccountPasswordChange) {
  const [observed] = await db.select().from(passwordCredentials).where(eq(passwordCredentials.userId, userId));
  if (observed && (!input.currentPassword || !await verifyPassword(input.currentPassword, observed.passwordHash))) {
    fail(403, 'Your current password is incorrect.');
  }
  const passwordHash = await hashPassword(input.newPassword);
  const recoveryCode = createRecoveryCode();
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(usersTable).where(eq(usersTable.id, userId)).for('update');
    if (!row) fail(401, 'Sign in to manage your account.');
    const [current] = await tx.select().from(passwordCredentials).where(eq(passwordCredentials.userId, userId)).for('update');
    if (current?.version !== observed?.version || current?.passwordHash !== observed?.passwordHash) {
      fail(409, 'Your account security changed in another session. Reload and try again.');
    }
    const email = normalizeLoginEmail(current?.loginEmail || row.email || input.email || '');
    if (!email) fail(400, 'Enter an email address for your account.');
    if (input.email && normalizeLoginEmail(input.email) !== email) fail(400, 'This operation cannot change an existing login email.');
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${email}))`);
    const [other] = await tx.select({ id: usersTable.id }).from(usersTable)
      .where(and(sql`lower(trim(${usersTable.email})) = ${email}`, ne(usersTable.id, userId))).limit(1);
    if (other) fail(409, 'This email is not available for this account. Contact the app owner.');
    const version = (current?.version ?? 0) + 1;
    if (current) {
      await tx.update(passwordCredentials).set({
        passwordHash, recoveryHash: hashRecoveryCode(recoveryCode), version, updatedAt: new Date(),
      }).where(eq(passwordCredentials.userId, userId));
    } else {
      // The caller has already proved ownership through its existing session.
      // Retain its user ID and all workspace memberships; no email-based merging.
      await tx.insert(passwordCredentials).values({
        userId, loginEmail: email, passwordHash, recoveryHash: hashRecoveryCode(recoveryCode), version,
      });
    }
    await tx.update(usersTable).set({ email, updatedAt: new Date() }).where(eq(usersTable.id, userId));
    await tx.delete(sessionsTable).where(sql`${sessionsTable.sess}->'user'->>'id' = ${userId}`);
    const user = accountUser({ ...row, email }, true);
    const sid = await createSession({ user, authMethod: 'password', passwordVersion: version }, tx);
    return { email, recoveryCode, sid };
  });
}

export async function rotateLocalRecoveryCode(userId: string, password: string) {
  const [observed] = await db.select().from(passwordCredentials).where(eq(passwordCredentials.userId, userId));
  if (!await verifyPassword(password, observed?.passwordHash) || !observed) fail(403, 'Your current password is incorrect.');
  const recoveryCode = createRecoveryCode();
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(passwordCredentials).where(eq(passwordCredentials.userId, userId)).for('update');
    if (!current || current.version !== observed.version || current.passwordHash !== observed.passwordHash) {
      fail(409, 'Your password changed in another session. Reload and try again.');
    }
    await tx.update(passwordCredentials).set({ recoveryHash: hashRecoveryCode(recoveryCode), updatedAt: new Date() })
      .where(eq(passwordCredentials.userId, userId));
  });
  return { email: observed.loginEmail, recoveryCode };
}
