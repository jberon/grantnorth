import type { ApplicationSection, ChecklistItem } from "@workspace/api-zod";
import type { municipalities, projects } from "@workspace/db";
import { createHash } from "node:crypto";

export function applicationRevision(row: { sections: ApplicationSection[]; checklist: ChecklistItem[] }): string {
  return createHash("sha256").update(JSON.stringify([row.sections, row.checklist])).digest("hex");
}

type Municipality = typeof municipalities.$inferSelect;
type Project = typeof projects.$inferSelect;
const usd = (value: string) => Number(value).toLocaleString("en-US", { style: "currency", currency: "USD" });
export function initialSections(org: Municipality, project: Project | null): ApplicationSection[] {
  return [
    { id: "summary", title: "Project summary", content: project ? `${project.title}\n\n${project.description}` : "", reviewed: false },
    { id: "need", title: "Statement of need", content: "", reviewed: false },
    { id: "approach", title: "Project approach & timeline", content: project?.timeline || "", reviewed: false },
    { id: "budget", title: "Budget narrative", content: project ? `Total project budget: ${usd(project.budget)}\nFunding required: ${usd(project.fundingRequired)}\nAvailable municipal match: ${usd(project.matchAvailable)}\n\n[INFORMATION NEEDED: Itemized costs, eligible cost basis, match sources, and funding commitments.]` : "", reviewed: false },
    { id: "outcomes", title: "Outcomes & evaluation", content: "", reviewed: false },
    { id: "capacity", title: "Municipal capacity", content: org.applicationInfo, reviewed: false },
  ];
}
export function initialChecklist(): ChecklistItem[] {
  return [
    { id: "notice", title: "Read the full official notice, amendments, and required forms", done: false },
    { id: "eligibility", title: "Verify municipal applicant eligibility and geographic restrictions", done: false },
    { id: "match", title: "Verify eligible costs, cost sharing, and funding commitments", done: false },
    { id: "registration", title: "Confirm required registrations and authorized signatory", done: false },
    { id: "attachments", title: "Add every notice-specific attachment to this internal checklist", done: false },
    { id: "review", title: "Complete staff review and submit through the official agency portal", done: false },
  ];
}
export function missingApplicationInfo(org: Municipality, project: Project | null, sections: ApplicationSection[]): string[] {
  const missing: string[] = [];
  if (!project) missing.push("No municipal project is linked.");
  if (!org.contactName || !org.contactEmail) missing.push("Municipal application contact is incomplete.");
  if (!org.uei) missing.push("UEI is not recorded; verify whether it is required for this opportunity.");
  if (!org.population) missing.push("Verified population is not recorded.");
  if (project && !project.description.trim()) missing.push("Project description is empty.");
  if (project && !project.startDate && !project.timeline.trim()) missing.push("Project timeline is not recorded.");
  if (sections.some((section) => !section.content.trim())) missing.push("One or more draft sections are empty.");
  const unreviewed = sections.filter((section) => !section.reviewed).length;
  if (unreviewed) missing.push(`${unreviewed} draft section${unreviewed === 1 ? "" : "s"} still require human review.`);
  if (sections.some((section) => /\[INFORMATION NEEDED:/i.test(section.content))) missing.push("Resolve the information-needed placeholders in the draft.");
  missing.push("Verify notice-specific requirements; the internal checklist is not an official completeness determination.");
  return missing;
}
