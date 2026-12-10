import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { HttpError } from './errors';

// OWASP's scrypt N=2^16, r=8, p=2 configuration. Bound concurrency as each
// operation needs roughly 64 MiB; don't allow login traffic to exhaust memory.
const N = 65536;
const r = 8;
const p = 2;
let activeHashes = 0;
const DUMMY_SALT = Buffer.alloc(16, 0x9a);

async function derive(password: string, salt: Buffer): Promise<Buffer> {
  if (activeHashes >= 4) throw new HttpError(429, 'Account sign-in is busy. Please try again in a moment.');
  activeHashes++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, 64, { N, r, p, maxmem: 96 * 1024 * 1024 }, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
  } finally {
    activeHashes--;
  }
}

export function checkNewPassword(password: string): void {
  if (password.length < 12 || password.length > 128 || !password.trim()) {
    throw new HttpError(400, 'Use a password or passphrase between 12 and 128 characters.');
  }
  if (/^(.)\1+$/u.test(password) || /^(password|qwerty|letmein|123456|abcdef)(?:\d|password|qwerty|letmein|123456|abcdef)*$/i.test(password)) {
    throw new HttpError(400, 'Choose a less predictable password or a longer, unique passphrase.');
  }
}

export async function hashPassword(password: string): Promise<string> {
  checkNewPassword(password);
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded?: string | null): Promise<boolean> {
  const parts = encoded?.split('$') ?? [];
  const valid = parts.length === 6 && parts[0] === 'scrypt' &&
    parts[1] === String(N) && parts[2] === String(r) && parts[3] === String(p) &&
    /^[a-f0-9]{32}$/.test(parts[4]!) && /^[a-f0-9]{128}$/.test(parts[5]!);
  // Unknown accounts still pay the same hashing cost, avoiding a fast
  // nonexistent-email branch. No user-controlled work factors are accepted.
  const key = await derive(password, valid ? Buffer.from(parts[4]!, 'hex') : DUMMY_SALT);
  const expected = valid ? Buffer.from(parts[5]!, 'hex') : Buffer.alloc(64);
  return timingSafeEqual(key, expected) && valid;
}

export function createRecoveryCode(): string {
  return randomBytes(24).toString('hex').toUpperCase().match(/.{8}/g)!.join('-');
}

function normalizedRecoveryCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(`municipal-account-recovery:${normalizedRecoveryCode(code)}`).digest('hex');
}

export function verifyRecoveryCode(code: string, digest?: string | null): boolean {
  const valid = /^[A-F0-9]{48}$/.test(normalizedRecoveryCode(code)) &&
    typeof digest === 'string' && /^[a-f0-9]{64}$/.test(digest);
  const expected = valid ? Buffer.from(digest!, 'hex') : Buffer.alloc(32);
  return timingSafeEqual(Buffer.from(hashRecoveryCode(code), 'hex'), expected) && valid;
}
