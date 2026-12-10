import type { OpportunitySnapshot, projects, municipalities } from "@workspace/db";
import type { MatchAssessment } from "@workspace/api-zod";
import { statusChecked } from "./grants-gov";

export const sectorTerms: Record<string, string[]> = {
  Water: ["water", "wastewater", "sewer", "drinking water"],
  Infrastructure: ["infrastructure", "capital improvement", "public works"],
  Parks: ["park", "parks", "recreation", "outdoor", "trail"],
  "Public safety": ["safety", "fire", "police", "emergency"],
  Housing: ["housing", "homeless", "shelter"],
  Transportation: ["transportation", "transit", "road", "streets", "pedestrian"],
  Environment: ["environment", "environmental", "resilience", "conservation", "climate"],
  "Community development": ["community", "economic development", "neighborhood"],
  Other: [],
};
const dollars = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
export function assessMatch(project: typeof projects.$inferSelect, municipality: typeof municipalities.$inferSelect, grant: OpportunitySnapshot): MatchAssessment {
  const reasons: string[] = [], disqualifiers: string[] = [], unknowns: string[] = [];
  let score = 0;
  const text = `${grant.title} ${grant.category} ${grant.description}`.toLowerCase();
  const terms = (sectorTerms[project.sector] ?? []).filter((term) => new RegExp(`\\b${term}\\b`, "i").test(text));
  if (terms.length) { score += 25; reasons.push(`Sector keywords align with ${project.sector}: ${terms.slice(0, 3).join(", ")}. This is a keyword comparison, not a program-scope determination.`); }
  else unknowns.push(`No clear ${project.sector} sector alignment was found in the available notice text.`);
  if (grant.states.length) {
    if (grant.states.includes(municipality.state)) { score += 15; reasons.push(`The recorded geography includes ${municipality.state}.`); }
    else disqualifiers.push(`Recorded geography is ${grant.states.join(", ")}, not ${municipality.state}.`);
  } else unknowns.push("Geographic restrictions are not available as structured data; verify the service area and jurisdiction in the notice.");

  const types = grant.eligibleApplicantTypes.join(" ");
  if (/city|township|county governments|local government|municipal|unrestricted/i.test(types)) {
    score += 25; reasons.push("Published applicant categories include local governments or unrestricted applicants. Additional restrictions and pass-through rules still require review.");
  } else if (!types || /other|additional|clarification/i.test(types)) {
    unknowns.push("Direct municipal applicant eligibility is not established by the available categories. Review the full eligibility text and any pass-through requirement.");
  } else disqualifiers.push(`Municipalities are not listed as direct applicants in the published categories: ${types}. A pass-through route, if any, must be verified separately.`);

  const requested = Number(project.fundingRequired);
  if (!requested) unknowns.push("Project funding required has not been entered.");
  else if (grant.fundingMax == null && grant.fundingMin == null) unknowns.push("The notice does not supply a structured per-award funding range.");
  else if (grant.fundingMax != null && requested > grant.fundingMax) {
    score += 5; reasons.push(`The ${dollars(grant.fundingMax)} award ceiling could only partially cover the ${dollars(requested)} project funding gap.`);
    unknowns.push("Confirm whether partial funding and a revised request amount are viable.");
  } else if (grant.fundingMin != null && requested < grant.fundingMin) {
    disqualifiers.push(`The ${dollars(requested)} requested amount is below the recorded minimum award of ${dollars(grant.fundingMin)}.`);
  } else { score += 15; reasons.push("Project funding required is within the published award bounds that are available."); }

  const status = statusChecked(grant.status, grant.deadline);
  if (status === "Closed" || status === "Archived") disqualifiers.push(`The opportunity is ${status.toLowerCase()} or its recorded deadline has passed.`);
  else if (status === "Open" && grant.deadline) { score += 10; reasons.push(`The recorded closing date is ${grant.deadline}; confirm the exact cutoff time and any amendments.`); }
  else unknowns.push(status === "Forecasted" ? "This is a forecast, not a confirmed open application window." : "The open application window or exact deadline is not confirmed.");

  if (grant.requiresMatch === false) { score += 10; reasons.push("The available record explicitly reports no cost-sharing requirement."); }
  else if (grant.requiresMatch === true && grant.matchPercent != null && Number(project.budget) > 0) {
    const needed = Math.round(Number(project.budget) * grant.matchPercent) / 100;
    if (Number(project.matchAvailable) >= needed) { score += 10; reasons.push(`Available match covers ${dollars(needed)}, based on the entered ${grant.matchPercent}% of total project cost.`); }
    else disqualifiers.push(`Available match (${dollars(Number(project.matchAvailable))}) is below ${dollars(needed)} using the entered percentage of total project cost.`);
    unknowns.push("Verify the eligible cost basis and allowed cash/in-kind contributions; manual percentages are not independently verified.");
  } else unknowns.push(grant.requiresMatch === true ? "Cost sharing is required, but its percentage/basis is not supplied. Do not assume the available match is sufficient." : "Cost-sharing requirements are unknown.");

  unknowns.push("Review population thresholds, subrecipient rules, allowable activities, registrations, attachments, and all notice-specific conditions.");
  return {
    score: disqualifiers.length ? 0 : Math.min(75, score),
    reasons, disqualifiers, unknowns,
    disclaimer: "Advisory fit score, not confirmed eligibility or an award prediction. Weights: sector 25, geography 15, applicant category 25, funding 15, deadline 10, cost sharing 10. Unknown conditions cap the score at 75; explicit recorded conflicts yield 0. Review the official notice and contact the funding agency before applying.",
  };
}
