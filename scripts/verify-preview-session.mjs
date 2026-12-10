import assert from "node:assert/strict";
import { PreviewBrowser } from "./test-http.mjs";

const visitor = new PreviewBrowser();
const response = await visitor.request("/workspace");
assert.equal(response.status, 401, "An embedded visitor must sign in; no anonymous fallback");
assert(!response.headers.getSetCookie().some((cookie) => /^mg_demo=[^;]/.test(cookie)), "No demo session is issued");
assert.equal((await visitor.request("/dashboard")).status, 401);
const login = await visitor.request("/login");
assert.equal(login.status, 302);
assert(login.headers.get("location").startsWith("/sign-in?"), "Sign-in stays inside the app");
const challenge = await visitor.request("/auth/challenge");
assert.equal(challenge.status, 200);
const header = challenge.headers.getSetCookie().find((cookie) => cookie.startsWith("__Host-mg_auth="));
assert(header?.includes("HttpOnly") && header.includes("Secure") && /SameSite=(Lax|None)/.test(header), "Browser-bound auth cookie stays HttpOnly and Secure through the preview proxy");
assert.equal((await visitor.request("/auth/sign-in", { method: "POST", body: { email: "nobody@example.org", password: "not-used" }, csrf: false })).status, 403);
console.log("PASS: no anonymous preview fallback; account challenge cookies are HttpOnly and Secure, and public sign-in requires CSRF. Actual browser sign-in is verified separately.");
