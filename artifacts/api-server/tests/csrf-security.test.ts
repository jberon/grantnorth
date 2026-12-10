import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";
import { csrfFor, csrfProtection } from "../src/lib/security";
import { HttpError } from "../src/lib/errors";

// Pure middleware checks: no accounts, database writes, or network requests.
const session = randomBytes(32).toString("hex");
const validToken = csrfFor(session);
let checks = 0;

function check(token?: string, options: { method?: string; authenticated?: boolean; origin?: string } = {}) {
  const headers: Record<string, string | undefined> = {
    host: "municipality.example",
    origin: options.origin ?? "https://municipality.example",
    "x-csrf-token": token,
  };
  const req = {
    method: options.method ?? "POST",
    cookies: { sid: session },
    isAuthenticated: () => options.authenticated ?? true,
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
  let called = false;
  let result: unknown;
  csrfProtection(req, {} as Response, (error?: unknown) => { called = true; result = error; });
  assert.ok(called, "Middleware must complete through next, not throw");
  checks++;
  return result;
}

assert.equal(check(validToken), undefined, "The session's CSRF token is accepted");
assert.equal(check(undefined, { method: "GET", authenticated: false }), undefined, "Read-only requests need no CSRF token");

for (const token of [undefined, "", "0".repeat(63), "0".repeat(65), "0".repeat(64), "z".repeat(64), "é".repeat(64)]) {
  const result = check(token);
  assert.ok(result instanceof HttpError && result.status === 403, "Malformed or incorrect tokens are rejected without a server error");
}
assert.equal((check(validToken, { authenticated: false }) as HttpError).status, 401, "Authentication is still required");
assert.equal((check(validToken, { origin: "https://untrusted.example" }) as HttpError).status, 403, "A correct token does not permit a cross-origin mutation");

console.log(`PASS: ${checks} CSRF middleware boundary checks.`);
