import assert from "node:assert/strict";
import { test } from "node:test";
import { getSafeReturnTo } from "../src/lib/auth-return-path";

test("sign-in returns to intended app pages with query and fragment intact", () => {
  for (const path of ["/", "/projects", "/applications/abc?tab=notes#draft", "/discover?q=water%20systems"]) {
    assert.equal(getSafeReturnTo(path), path);
  }
  assert.equal(getSafeReturnTo("/a/../projects"), "/projects");
});

test("sign-in rejects outside origins, control characters and oversized paths", () => {
  for (const path of [undefined, null, 1, "https://outside.invalid", "//outside.invalid", "/\\outside.invalid", "/\t/outside.invalid", "/%09/outside.invalid", "/%5coutside.invalid", "/projects\r\nX-Header:value", "/%ZZ", `/${"x".repeat(2048)}`]) {
    assert.equal(getSafeReturnTo(path), "/");
  }
});

test("sign-in cannot return into API actions through normalization tricks", () => {
  for (const path of ["/api", "/api/logout", "/api?test", "/a/../api/logout", "/a/%2e%2e/api/logout", "/%61pi/logout", "/%2fapi/logout"]) {
    assert.equal(getSafeReturnTo(path), "/");
  }
});
