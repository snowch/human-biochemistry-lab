# Course delivery gates

**Canonical teaching standard:** [Shared course and lab quality guide](https://github.com/snowch/course-and-lab-shared/blob/main/docs/course-design-guide.md) ([repository](https://github.com/snowch/course-and-lab-shared)). Review every new or changed lesson against the current guide before merging. Record the rendered learner journey, simplification findings and preservation map in `docs/course-audit/`. Do not duplicate the generic standard here. In particular, present predetermined worked comparisons directly; justify each remaining editable exploration and test that controls, evidence and feedback stay together on narrow screens.

For each chapter or change to learner-facing scientific claims, evidence, or model behavior:

1. **Implementation**: implement the scoped slice and claim-linked sources. Keep the published course educational, non-clinical and within the project's safety boundaries.
2. **Independent scientific editorial review**: delegate to a Codex agent who did not implement the reviewed material. Read [the editorial protocol](docs/editorial.md). The reviewer must read actual cited source text, assess every claim and lesson, examine models and feedback, and flag unsupported, misleading or unsafe content. They must record their own findings; do not manufacture or auto-approve a review.
3. **Corrections and re-review**: resolve substantive findings and have the independent reviewer verify the corrected revision before recording approval. Keep review findings and limitations auditable.
4. **Pedagogical and technical review**: verify the shared guide against actual rendered lessons (prerequisites, direct worked cases, meaningful optional exploration, mobile containment, recovery and verification). A separate agent reviews code, accessibility, tests and privacy. Run `npm run check`. The editorial validation gate must pass on the exact reviewed scientific material.
5. **Integration**: use a scoped PR; only merge when scientific, pedagogical and technical reviews, schema validation and CI pass. Record reviewers' conclusions and outstanding limitations in the PR. Never bypass a failed gate.

A Codex agent's scientific editorial review is AI-assisted review, not qualified human scientific/medical approval. Do not claim human credentials or clinical validation. Where evidence cannot be verified, correct or omit the claim (or transparently limit the draft); never present unsupported clinical guidance. Publication remains an educational draft.

When a scientific-content fingerprint changes, the existing approval is stale. A fresh independent review is required; simply replacing the fingerprint is not a review.

## Planned curriculum

Strict, metadata-only `planned` outlines may be merged after technical review and CI; they do not represent published science or require a fabricated approval. Never insert scientific claims, evidence, tasks or model content into a planned record. To publish a chapter, complete all four lessons, add claim-linked evidence and lab implementations, set status to `published`, and follow all gates above. Planned lessons must not count toward reading progress or be suggested by Start/Resume. Shared fingerprint-bound changes still require independent re-review of existing published chapters.
