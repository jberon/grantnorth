---
name: Federal notice provenance
description: An ambiguous Grants.gov field can misattribute a real federal notice to its contact person.
---

Use official agency metadata or the owning-agency code for a federal notice's funder. Do not trust a synopsis field solely because it is named `agencyName`.

**Why:** A live Grants.gov detail response placed the grant contact's name and job title in `synopsis.agencyName`, while `agencyDetails.agencyName` correctly identified the federal agency. Prioritizing the synopsis silently turned accurate upstream data into an incorrect attribution.

**How to apply:** Check field meaning against the live provider and official notice when changing normalization. Preserve source timestamps and unknown values rather than substituting contact text or an inferred agency.
