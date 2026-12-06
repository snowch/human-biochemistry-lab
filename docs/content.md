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

Run `npm run validate` to detect incomplete records, mismatched claim links, orphan IDs, duplicate lesson IDs, unsafe non-HTTPS links and invalid assessment keys. Automated checks do not verify that a source supports a claim; a human scientific editorial review remains necessary. Extend the schema and tests as new lab types are introduced.
