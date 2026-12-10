import type { Application } from "@workspace/api-zod";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Self-contained, escaped HTML. It never embeds files or untrusted markup. */
export function printableApplication(app: Application, municipality: string, nonce: string): string {
  const opportunity = app.pipeline.opportunity;
  const source = opportunity.sourceUrl && /^https?:\/\//i.test(opportunity.sourceUrl)
    ? `<a href="${escape(opportunity.sourceUrl)}" rel="noopener noreferrer" target="_blank">${escape(opportunity.sourceUrl)}</a>`
    : "No source link recorded";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Application draft — ${escape(opportunity.title)}</title>
<style>
  :root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#edf1f4;color:#182937;font:15px/1.65 system-ui,sans-serif}
  main{max-width:850px;margin:32px auto;padding:48px;background:white;border:1px solid #d7e0e6}
  h1{font-size:28px;line-height:1.2;margin:12px 0}h2{font-size:18px;margin-top:30px;break-after:avoid}
  p{margin:8px 0}.eyebrow{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#146b67}
  .notice{padding:14px;border-left:3px solid #b47621;background:#fff8e9;font-size:13px}
  .meta,.review,footer{color:#52616e;font-size:12px}.content{white-space:pre-wrap;overflow-wrap:anywhere}
  a{color:#146b67;overflow-wrap:anywhere}li{margin:5px 0}button{padding:10px 18px;background:#125b57;border:0;color:white;border-radius:4px;font:inherit;cursor:pointer}
  .toolbar{max-width:850px;margin:24px auto 0;display:flex;gap:14px;align-items:center;padding:0 16px;font-size:13px}
  footer{border-top:1px solid #d7e0e6;margin-top:32px;padding-top:12px}
  @media(max-width:600px){main{margin:12px;padding:24px}.toolbar{flex-wrap:wrap}}
  @page{size:A4;margin:18mm}
  @media print{body{background:white;font-size:11pt}.toolbar{display:none}main{max-width:none;border:0;margin:0;padding:0}.notice{background:none}a{color:inherit}h1{font-size:22pt}.review{break-after:avoid}}
</style></head><body>
<div class="toolbar"><button type="button" id="print">Print / Save as PDF</button><span>Choose “Save as PDF” in your browser’s print dialog.</span></div>
<main><div class="eyebrow">GrantNorth · Working draft</div>
<h1>${escape(opportunity.title)}</h1><p>${escape(municipality)}</p>
<div class="notice"><strong>DRAFT — HUMAN REVIEW REQUIRED.</strong> This is not a submitted application. Verify the official forms, eligibility, every statement and amount, attachments, amendments, and deadline. Submit only through the agency's designated process.</div>
<p class="meta">Stage: ${escape(app.pipeline.stage)} · Saved: ${escape(app.updatedAt)} · Exported: ${new Date().toISOString()}</p>
<p class="meta">Source: ${source}<br>Source last checked: ${escape(opportunity.lastCheckedAt)}. Saved notice details can change.</p>
${app.sections.map((section) => `<section><h2>${escape(section.title)}</h2><div class="review">Staff review: ${section.reviewed ? "Marked reviewed" : "Not reviewed"}</div><div class="content">${escape(section.content || "[INFORMATION NEEDED: This section is empty.]")}</div></section>`).join("\n")}
<h2>Internal checklist</h2><p class="meta">Verify every item against the current official notice.</p>
<ul>${app.checklist.map((item) => `<li>${item.done ? "[Done]" : "[Pending]"} ${escape(item.title)}</li>`).join("")}</ul>
<h2>Missing information and review notes</h2><ul>${app.missingInfo.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>
<h2>Private document index</h2><p class="meta">Files are not embedded or shared by this export.</p>
${app.documents.length ? `<ul>${app.documents.map((file) => `<li>${escape(file.name)}</li>`).join("")}</ul>` : "<p>No documents attached.</p>"}
<footer>GrantNorth is a preparation workspace, not the funding agency or submission system.</footer></main>
<script nonce="${nonce}">document.getElementById("print").addEventListener("click",function(){window.print()})</script></body></html>`;
}
