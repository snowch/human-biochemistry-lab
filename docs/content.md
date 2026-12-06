# Content and evidence

The build uses JSON content, semantic HTML and small browser modules. `content/chapter-1.json` is the first vertical slice. A chapter has a stable slug `id`, positive `number`, `title`, `description`, and exactly four `lessons`. Lesson fields:

- stable slug `id`, `title`, opening `question`, `outcome`, `intro`;
- `definitions`: term/definition pairs;
- `sections`: heading, paragraph array and evidence ID array;
- `prediction`: prompt and choice array; `lab`: kind and prompt;
- `interpretation`: paragraphs; `evidence`: complete list of supporting claim IDs;
- `check`: prompt, text/feedback options and a zero-based correctIndex;
- `takeaway`, `reading`: label and HTTPS link pairs.

Each record in `content/evidence.json` identifies a single bounded claim and lesson: id, lessonId, claim, category, source (title, authors, year, URL), design, population, outcomeType, limitations, dateChecked (ISO date), reviewStatus. Editorial categories describe what kind of evidence supports a statement; they are not clinical GRADE ratings. Reuse source references but give distinct claims distinct stable IDs. Cite exact claims, not just a broad bibliography. Model assumptions and synthetic outputs are not observed human data.

Run `npm run validate` to detect incomplete records, mismatched claim links, orphan IDs, duplicate lesson IDs, unsafe non-HTTPS links and invalid assessment keys. Automated checks do not verify that a source supports a claim; an independent Codex scientific editorial review is required before merge, and qualified human review remains outstanding. Extend the schema and tests as new lab types are introduced.

## Scientific editorial gate

Each chapter must have an approved, current report in `content/reviews/<chapter-id>.json` with `chapterId`, `reviewer` (the independent Codex scientific editorial agent), ISO `reviewedAt`, `decision`, `claims` (each ID, assessment, sourceLocation, notes), `lessonFindings` (lessonId and notes), `modelNotes`, `findings`, `limitations`, and `contentDigest`. See the [editorial protocol](editorial.md). Approval is not a clinical evidence rating or a qualified human review.

Run `node scripts/editorial-gate.mjs digest <chapter-id>` to compute the current fingerprint for the independent reviewer. This read-only command does not approve anything. `npm run validate` requires that the review report match the content, evidence and reviewed scientific source assets; `npm run build` and CI run this gate. Non-informational findings require explicit resolutions. When adding a scientifically meaningful component or illustration, extend the reviewed source list in `scripts/editorial-gate.mjs`.
