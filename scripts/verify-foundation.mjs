import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PreviewBrowser, base } from "./test-http.mjs";

let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };
const visitor = new PreviewBrowser();
check((await visitor.request("/healthz")).status === 200, "API is healthy");
const auth = await visitor.request("/auth/user");
check(auth.status === 200 && auth.data.user === null, "Signed-out status is explicit");
for (const path of ["/workspace", "/municipalities", "/projects", "/pipeline", "/dashboard", "/applications", "/awards", "/tasks", "/grants?source=federal"]) {
  check((await visitor.request(path)).status === 401, "Anonymous data access is blocked");
}
visitor.cookies.set("mg_demo", randomBytes(32).toString("hex"));
check((await visitor.request("/workspace")).status === 401, "Legacy demo cookies never open a workspace");
check((await visitor.request("/municipalities", { method: "POST", body: { name: "Unauthorized", state: "NC" } })).status === 401, "Anonymous workspace creation is blocked");
const callback = await visitor.request("/callback");
check(callback.status === 302 && callback.headers.get("location") === "/sign-in", "Legacy callback returns to app-owned sign-in");
const login = await visitor.request("/login?returnTo=%2Fprojects%3Fstatus%3DPlanning");
check(login.status === 302 && login.headers.get("location").startsWith("/sign-in?"), "Sign-in stays in the app; no external identity account is required");
const redirect = new URL(login.headers.get("location"), "https://local.invalid");
check(redirect.searchParams.get("returnTo") === "/projects?status=Planning", "Intended route survives local sign-in");
const external = await visitor.request("/login?returnTo=https://example.org");
check(new URL(external.headers.get("location"), "https://local.invalid").searchParams.get("returnTo") === "/", "External return destinations are rejected");
for (const [contentType, body, expected] of [
  ["application/json", '{"broken":', 400],
  ["application/json; charset=iso-8859-1", "{}", 415],
  ["application/json", JSON.stringify({ tooLarge: "x".repeat(1024 * 1024) }), 400],
]) {
  const response = await fetch(`${base}/api/auth/sign-in`, {
    method: "POST", headers: { "Content-Type": contentType }, body, signal: AbortSignal.timeout(15000),
  });
  check(response.status === expected, "Malformed bodies receive a safe client error");
  check(response.headers.has("ratelimit"), "Malformed bodies cannot bypass request throttling");
  check(response.headers.get("cache-control") === "no-store", "Account error responses cannot be cached");
  await response.text();
}
console.log(`PASS: ${checks} signed-out/authentication boundary checks. Local credential and recovery flows are verified by tests/local-auth.ts.`);
