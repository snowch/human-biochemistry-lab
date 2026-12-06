# Scientific editorial review protocol

## Status and scope

Human Biochemistry Lab is an educational draft, not a diagnostic or treatment resource. Scientific editorial review is performed by an **independent Codex agent**, separate from implementation and technical code review. This is AI-assisted scientific editorial review; it is not approval by a qualified human scientist or clinician and does not establish clinical validity.

Chapter 1 teaches general human chemical communication using an abstract receptor model. Chapter 2 teaches biological regulation using an abstract feedback-loop model. Neither models individual physiology, clinical interpretation, treatment or ways to manipulate physiology. Review records for published chapters are in [content/reviews](../content/reviews/).

Planned chapters contain titles and stable IDs only. They do not have review reports, and the learner-facing pages explicitly say that content is not yet available and make no review-approval claim. Scientific editorial approval is required to promote each planned chapter to published, not to display its empty outline.

## Mandatory review before merge

1. The implementer maps material scientific claims to bounded evidence records and supplies original, accessible explanations, investigations, assumptions, feedback and limitations.
2. An independent scientific editorial agent reads the entire proposed chapter and actually accesses the cited sources (not just titles or snippets). Check each exact claim, study design/population, endpoints, units, citation metadata and whether the evidence supports the claim's strength. Log the section or passage that supports each claim in the report. Distinguish established mechanisms, associations, causal findings, mixed evidence and illustrations. Do not invent sources, data, review credentials or approvals.
3. Review the scientific accuracy and intent of definitions, diagrams, examples, predictions, interpretations, feedback and takeaway statements; check that a model calculates its stated dimensionless assumptions and never masquerades as measured data or a prediction for a real person. Look for overstatements, ambiguity, unsupported clinical interpretations, risky activities, and inappropriate conclusions about unmeasured mechanisms. No diagnostic, treatment or prescribing advice.
4. Record findings with severity, location, detail and recommendation. If a source is inaccessible, a claim unverified, or a substantive issue remains, mark the decision `changes-required` and resolve it before approval. The implementer makes corrections; the same independent reviewer rechecks the revised material. Retain corrected findings and limitations in the final report.
5. Store the reviewer's approved, dated report with claim-level and lesson-level assessments and its matching content fingerprint. Technical review remains a separate gate. The merge agent must inspect both reviews and passing CI rather than rely on the mere existence of a report.

## Machine-readable review record

Each published chapter has a JSON file at `content/reviews/<chapter-id>.json`. It contains the chapter identifier, reviewer role, review date and decision, exact claim assessments with source locations and notes, lesson-level findings, model notes, resolved findings, limitations and a SHA-256 content fingerprint. The validator requires an independent Codex-agent approval covering every claim and lesson. It rejects stale fingerprints, missing reports and unapproved or incomplete assessments. See the schema and command in [content.md](content.md).

The fingerprint binds the reviewed scientific material (chapter JSON, associated evidence records, model and lab source, scientific illustration assets, and the shared page generator that includes scientific fallback values). A change to those files requires a new independent review, even for a shared generator change; unrelated technical files need only the technical gate. Automated checks confirm freshness and completeness of the record, **not the truth of claims or the identity/independence of a reviewer**. The merge agent must ensure a distinct reviewing agent performed the review. Do not merely recompute a fingerprint or set an approved status without a new review.

## Clinical and scientific limits

Sources and an AI review improve traceability, but they are not a substitute for qualified human scientific or medical review. Record any future qualified review honestly (reviewer's role/qualifications, date, scope, sources, findings and limits). Do not claim such review unless it actually occurred. Keep model outputs explicitly illustrative, practical work voluntary, and health concerns directed to qualified clinicians.

The Chapter 1 receptor lab uses dimensionless illustrative quantities and simplified shared-signal assumptions. It does not estimate concentrations, individual responses, treatment effects or receptor kinetics in a real person. See model source and tests for details.

The Chapter 2 feedback explorer is a deterministic comparison of simplified discrete-time negative feedback under a fictional disturbance and optional reference change. Feedback strengths, index magnitudes, delays and time steps have no physiological units or clinical interpretation. It illustrates consequences of the chosen mathematical assumptions, not how a body would respond to an intervention.
