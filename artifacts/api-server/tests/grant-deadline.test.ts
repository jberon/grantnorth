import assert from "node:assert/strict";
import test from "node:test";
import { statusChecked, today } from "../src/lib/grants-gov";

test("Date-only grant deadlines stay open until the Eastern date changes, not UTC midnight", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2026, 9, 10, 0, 30) });
  assert.equal(today(), "2026-10-09");
  assert.equal(statusChecked("Open", "2026-10-08"), "Closed");
  assert.equal(statusChecked("Open", "2026-10-09"), "Open");
  assert.equal(statusChecked("Open", "2026-10-10"), "Open");
  t.mock.timers.tick(4 * 60 * 60 * 1000);
  assert.equal(today(), "2026-10-10");
  assert.equal(statusChecked("Open", "2026-10-09"), "Closed");
  assert.equal(statusChecked("Open", "2026-10-10"), "Open");
});

test("Eastern date boundaries also handle winter time and a change of year", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1, 4, 30) });
  assert.equal(today(), "2026-12-31");
  assert.equal(statusChecked("Open", "2026-12-31"), "Open");
  t.mock.timers.tick(60 * 60 * 1000);
  assert.equal(today(), "2027-01-01");
  assert.equal(statusChecked("Open", "2026-12-31"), "Closed");
  assert.equal(statusChecked("Open", null), "Open");
  assert.equal(statusChecked("Closed", "2027-12-31"), "Closed", "A future date never reopens a notice closed by its source");
});
