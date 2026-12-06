# Content and evidence

The build uses JSON content, semantic HTML and small browser modules. `content/chapter-1.json` is the first vertical slice. All 15 chapters are separate `content/chapter-N.json` records with stable slug `id`, consecutive `number`, `title`, explicit `status`, and exactly four `lessons` with globally unique IDs.

- A `planned` chapter is strictly an outline: `id`, `number`, `title`, `status:"planned"`, and four lesson objects containing **only** `id` and `title`. No lesson prose, descriptions, evidence, models, or assessments may be present. Chapter and lesson URLs render honest planned shells; planned pages do not count toward progress, resume, or review approval.
- A `published` chapter has `status:"published"`, a chapter `description`, and complete lesson records. To publish an outline, keep its IDs and titles stable, add all required material and evidence, set the status to published, and obtain an independent approved review before merge. Empty or partial lessons cannot be promoted.

Published lesson fields:

- stable slug `id`, `title`, opening `question`, `outcome`, `intro`;
- `definitions`: term/definition pairs;
- `sections`: heading, paragraph array and evidence ID array;
- `prediction`: prompt and choice array; `lab`: kind (`receptor`, `concept` or `feedback`; all required worked comparisons rendered statically) and prompt;
- `interpretation`: paragraphs; `evidence`: complete list of supporting claim IDs;
- `check`: prompt, text/feedback options and a zero-based correctIndex;
- `takeaway`, `reading`: label and HTTPS link pairs.

Each record in `content/evidence.json` identifies a single bounded claim and lesson: id, lessonId, claim, category, source (title, authors, year, URL), design, population, outcomeType, limitations, dateChecked (ISO date), reviewStatus. Editorial categories describe what kind of evidence supports a statement; they are not clinical GRADE ratings. Reuse source references but give distinct claims distinct stable IDs. Cite exact claims, not just a broad bibliography. Model assumptions and synthetic outputs are not observed human data.

Run `npm run validate` to detect incomplete records, mismatched claim links, orphan IDs, duplicate lesson IDs, unsafe non-HTTPS links and invalid assessment keys. Automated checks do not verify that a source supports a claim; an independent Codex scientific editorial review is required before merge, and qualified human review remains outstanding. Extend the schema and tests as new lab types are introduced.

## Scientific editorial gate

Each published chapter must have an approved, current report in `content/reviews/<chapter-id>.json` with `chapterId`, `reviewer` (the independent Codex scientific editorial agent), ISO `reviewedAt`, `decision`, `claims` (each ID, assessment, sourceLocation, notes), `lessonFindings` (lessonId and notes), `modelNotes`, `findings`, `limitations`, and `contentDigest`. See the [editorial protocol](editorial.md). Approval is not a clinical evidence rating or a qualified human review.

Run `node scripts/editorial-gate.mjs digest <chapter-id>` to compute the current fingerprint for the independent reviewer. This read-only command does not approve anything. `npm run validate` requires that the review report match the content, evidence and reviewed scientific source assets; it rejects malformed planned outlines and evidence linked to planned lessons. Planned chapters are not editorially approved; they are eligible only after completing the full published schema. `npm run build` and CI run this gate. Non-informational findings require explicit resolutions. When adding a scientifically meaningful component or illustration, extend the reviewed source list in `scripts/editorial-gate.mjs`.

## Shared teaching and interaction standard

Review each new or changed lesson against the canonical [shared course and lab quality guide](https://github.com/snowch/course-and-lab-shared/blob/main/docs/course-design-guide.md). Record the course-specific audit and preservation evidence in [course-audit](course-audit/). Present predetermined worked comparisons directly from the canonical model; an optional interactive exploration must have a distinct learning question and local control/evidence boundary. `scripts/worked-cases.mjs` contains the current computed cases and concept diagrams and is bound to the scientific review fingerprint. Preserve stable lesson IDs, claim links, exact values, local-only learning state, and scientific/medical limitations.
