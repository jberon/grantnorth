import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const meta = (name: string) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = html.match(new RegExp(`<meta (?:property|name)="${escaped}" content="([^"]+)"`))?.[1];
  assert.ok(value, `Missing static sharing metadata: ${name}`);
  return value;
};
const pngDimensions = (path: string) => {
  const bytes = readFileSync(new URL(`../public/${path}`, import.meta.url));
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${path} must be a real PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), size: bytes.length };
};

test("message previews have the approved brand and an absolute public image before JavaScript runs", () => {
  assert.match(html, /<title>GrantNorth · Municipal Grant Management<\/title>/);
  assert.equal(html.includes("Municipal Grant AI"), false);
  assert.equal(meta("og:site_name"), "GrantNorth");
  assert.match(meta("og:title"), /^GrantNorth/);
  assert.equal(meta("twitter:card"), "summary_large_image");
  const page = new URL(meta("og:url"));
  const image = new URL(meta("og:image"));
  assert.equal(page.protocol, "https:");
  assert.equal(image.protocol, "https:");
  assert.equal(image.origin, page.origin);
  assert.equal(image.hostname.endsWith(".replit.dev"), false);
  assert.equal(image.pathname, "/brand/grantnorth-social-v1.png");
  assert.equal(image.search, "");
  assert.equal(meta("og:image:secure_url"), image.href);
  assert.equal(meta("twitter:image"), image.href);
  assert.equal(meta("og:image:type"), "image/png");
  assert.match(meta("og:image:alt"), /^GrantNorth/);
  assert.equal(meta("twitter:image:alt"), meta("og:image:alt"));
  assert.ok(html.includes(`<link rel="canonical" href="${page.href}"`));
});

test("cover and phone/browser icons are real correctly sized lightweight assets", () => {
  const cover = pngDimensions("brand/grantnorth-social-v1.png");
  assert.equal(cover.width, Number(meta("og:image:width")));
  assert.equal(cover.height, Number(meta("og:image:height")));
  assert.equal(cover.width, 1200);
  assert.equal(cover.height, 630);
  assert.ok(cover.size < 1_000_000, "Sharing artwork should stay below 1 MB");
  for (const [file, size] of [["grantnorth-icon-32-v1.png", 32], ["grantnorth-apple-touch-v1.png", 180]] as const) {
    const image = pngDimensions(`brand/${file}`);
    assert.equal(image.width, size);
    assert.equal(image.height, size);
    assert.ok(html.includes(`%BASE_URL%brand/${file}`));
  }
  const mark = readFileSync(new URL("../public/brand/grantnorth-icon-v1.svg", import.meta.url), "utf8");
  assert.match(mark, /<svg\b/);
  assert.ok(html.includes("%BASE_URL%brand/grantnorth-icon-v1.svg"));
});
