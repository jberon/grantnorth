/** Live provider regression: a notice's synopsis agencyName can be contact text. */
import assert from "node:assert/strict";
import { pool } from "@workspace/db";
import { fetchFederal, plainText } from "../src/lib/grants-gov";

try {
  const id = 363657;
  const response = await fetch("https://api.grants.gov/v1/api/fetchOpportunity", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ opportunityId: id }),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.ok, true, "Live provider must respond successfully.");
  const body = await response.json();
  assert.equal(body.errorcode, 0);
  const officialAgency = body.data?.agencyDetails?.agencyName || body.data?.owningAgencyCode;
  assert.equal(typeof officialAgency, "string", "This real notice must supply official agency metadata.");
  const notice = await fetchFederal(`federal-${id}`);
  assert.equal(notice.agency, plainText(officialAgency), "Use the official agency, not the synopsis contact field.");
  assert.match(notice.sourceUrl!, /grants\.gov/);
  console.log("PASS: live federal notice attribution uses official agency metadata, not grant-contact text.");
} finally {
  await pool.end();
}
