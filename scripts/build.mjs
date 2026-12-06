/**
 * Generate useful static reading pages, progressively enhanced by local modules.
 * All links are page-relative so the same artifact works at a GitHub Pages subpath.
 */
import { readFile, writeFile, mkdir, rm, copyFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOfflineManifest } from './offline-manifest.mjs';
import { validateReports } from './editorial-gate.mjs';
import { validateContent } from './validate-content.mjs';
import { compareFeedback, resetFeedback, formatIndex } from '../src/feedback-model.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const readJSON = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const chapterFiles = (await readdir(resolve(root, 'content')))
  .filter(name => /^chapter-\d+\.json$/.test(name));
const chapters = (await Promise.all(chapterFiles.map(name => readJSON('content/' + name))))
  .sort((a, b) => a.number - b.number);
const entries = await readJSON('content/evidence.json');
const schemaErrors = validateContent(chapters, entries);
if (schemaErrors.length) throw new Error(schemaErrors.join('\n'));
const publishedChapters = chapters.filter(chapter => chapter.status === 'published');
const editorialErrors = await validateReports(chapters, entries, { rootDir: root });
if (editorialErrors.length) throw new Error(editorialErrors.join('\n'));
const reviews = new Map(await Promise.all(publishedChapters.map(async chapter => [chapter.id, await readJSON('content/reviews/' + chapter.id + '.json')])));
const evidenceById = new Map(entries.map(entry => [entry.id, entry]));
const lessons = chapters.flatMap(chapter => chapter.lessons.map((lesson, index) => ({
  ...lesson,
  chapter,
  number: chapter.number + '.' + (index + 1),
})));
const publishedLessons = lessons.filter(lesson => lesson.chapter.status === 'published');
const plannedLessons = lessons.filter(lesson => lesson.chapter.status === 'planned');
if (publishedLessons.length === 0) throw new Error('No published lessons to build');
for (const lesson of lessons) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(lesson.id)) throw new Error('Invalid lesson ID: ' + lesson.id);
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const externalURL = value => {
  const url = new URL(value);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Invalid research URL: ' + value);
  return esc(url.href);
};
const href = (base, lesson) => base + 'lessons/' + lesson.id + '/';
const chapterHref = (base, chapter) => base + 'chapters/' + chapter.id + '/';
const statusText = status => status === 'published' ? 'Available' : 'Planned';
const statusBadge = status => '<span class="status-badge" data-status="' + esc(status) + '">' + statusText(status) + '</span>';
const paragraphs = values => values.map(value => '<p>' + esc(value) + '</p>').join('\n');
const sourceLink = (id, lesson) => {
  const entry = evidenceById.get(id);
  if (!entry) throw new Error('Unknown evidence ID ' + id);
  return '<a class="citation" href="#evidence-' + esc(id) + '">Evidence ' + (lesson.evidence.indexOf(id) + 1) + '</a>';
};
const lessonSearch = lesson => [lesson.number, lesson.title, lesson.question, lesson.outcome,
  lesson.chapter.title, statusText(lesson.chapter.status), ...(lesson.definitions ?? []).map(d => d.term)].join(' ');
const lessonRows = (base, chapter, currentId = '') => chapter.lessons.map(lesson => {
  const full = lessons.find(item => item.id === lesson.id);
  return `<li data-search-item data-status="${esc(chapter.status)}" data-search-text="${esc(lessonSearch(full))}">
    <a class="lesson-row" data-lesson-link="${esc(full.id)}" href="${href(base, full)}"${full.id === currentId ? ' aria-current="page"' : ''}>
      <span class="lesson-number">${esc(full.number)}</span>
      <span>${esc(full.title)}</span>
      ${chapter.status === 'published' ? `<span class="read-indicator" data-read-indicator="${esc(full.id)}" hidden>Read</span>` : ''}
      <span class="row-arrow" aria-hidden="true">→</span>
    </a>
  </li>`;
}).join('\n');

const offline = `<details id="offline" class="offline"><summary>Offline access <span id="offline-badge"></span></summary><p id="offline-status" role="status" aria-live="polite">Offline access requires JavaScript and a supported browser.</p><progress id="offline-progress" hidden></progress><p class="actions"><button type="button" id="offline-save" disabled>Save offline copy</button> <button type="button" id="offline-check" disabled>Check for updates</button> <button type="button" id="offline-remove" disabled>Remove offline copy</button> <button type="button" id="offline-reload" hidden>Reload saved course</button></p><small>Course pages, available lessons and assets only. Research links require internet. Removing this copy does not clear reading progress.</small></details>`;

const header = base => `<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="header-inner"><a class="brand" href="${base}"><img src="${base}assets/icon.svg" width="38" height="38" alt=""><span>Human <strong>Biochemistry</strong> Lab</span></a>
    <nav aria-label="Main navigation">
      <a href="${base}#course">Contents</a>
      <a href="${base}#method">Method &amp; evidence</a>
      <a href="#offline">Offline</a>
      <label class="theme-control" data-js-only hidden><span class="visually-hidden">Theme</span><select id="theme-select" aria-label="Theme"><option value="system">System theme</option><option value="light">Light theme</option><option value="dark">Dark theme</option></select></label>
    </nav>
  </div>
</header>`;
const footer = (base, reviewed) => `<footer class="site-footer">
  <div>${offline}</div>
  <div class="foot-links"><a href="${base}">Course home</a> <a href="https://github.com/snowch/human-biochemistry-lab">Source on GitHub</a> <a href="https://snowch.github.io/labs/">Discover other labs</a></div>
  <p>Educational project${reviewed ? ' · Available lessons have AI-assisted scientific editorial review' : ''} · No qualified human scientific or medical approval.</p>
</footer>`;

function layout({ base, title, description, main, lesson, reviewed = false }) {
  const published = lesson?.chapter.status === 'published';
  const labKind = published ? lesson.lab.kind : null;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(description)}"><meta name="course-version" content="{{OFFLINE_VERSION}}">
<title>${esc(title)} · Human Biochemistry Lab</title>
<link rel="icon" href="${base}assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="${base}assets/site.css">${labKind ? `<link rel="stylesheet" href="${base}assets/${labKind}-lab.css">` : ''}
<script type="module" src="${base}assets/site.js"></script><script type="module" src="${base}assets/offline.js"></script>${labKind ? `<script type="module" src="${base}assets/${labKind}-lab.js"></script>` : ''}
</head>
<body data-base="${base}" data-lesson-ids="${esc(publishedLessons.map(l => l.id).join(' '))}"${published ? ` data-current-lesson="${esc(lesson.id)}"` : ''}>
${header(base)}
${main}
${footer(base, reviewed || published)}
</body></html>\n`;
}

const search = id => `<div class="search" data-js-only hidden><label for="${id}">Search lessons</label><input id="${id}" data-search type="search" placeholder="e.g. receptors"><p class="small search-count" data-search-count role="status"></p></div>`;
const draftNote = `<aside class="notice"><strong>Educational preview</strong><p>For general learning, not diagnosis, treatment or advice about changing medication, supplements or hormone levels. Investigations here are fictional, mathematical models—not your own chemical measurements. For health concerns, seek qualified clinical advice. Scientific editorial review is performed by an independent Codex agent. AI-assisted review is not qualified human scientific or medical approval.</p></aside>`;
const heroDiagram = `<figure class="hero-diagram">
  <div class="diagram-label">01 / Chemical communication</div>
  <img src="./assets/communication-diagram.svg" width="360" height="260" alt="A sending cell releases identical chemical signals towards two target cells. The signal fits the matching receptor on target A, which can respond. It does not fit the illustrated receptor on target B, so there is no direct response through that receptor.">
  <figcaption>Conceptual illustration, not to scale. The same signal can be recognised by one target and not another; the target's receptors and response machinery matter.</figcaption>
</figure>`;

const homeMain = `<main id="main" tabindex="-1">
  <section class="hero wrap">
    <div><p class="eyebrow">Free interactive course · In development</p>
      <h1>How your chemistry influences you, and how you influence it.</h1>
      <p class="lede">Explore the chemical messages that help regulate your body and brain. Learn to tell a plausible explanation from an outcome that was actually measured.</p>
      <div class="actions hero-actions"><a class="button primary" href="${href('./', publishedLessons[0])}" data-start-resume>Start the course →</a><a class="button secondary" href="#course">Explore lessons</a></div>
      <p class="small">No biology background or coding needed · 8–15 minutes per lesson · No accounts</p>
    </div>${heroDiagram}
  </section>
  <section class="wrap method-row" aria-label="Learning approach"><strong>Learn by doing</strong><ol><li>Predict</li><li>Explore</li><li>Interpret</li><li>Check</li></ol></section>
  <section id="course" class="wrap section">
    <div class="section-heading"><p class="eyebrow">Course contents</p><h2>Explore the full curriculum</h2><p>${chapters.length} chapters · ${lessons.length} lesson titles · ${publishedLessons.length} available · ${plannedLessons.length} planned. Start with an available lesson; planned chapters list the intended topics but have no lesson content yet.</p></div>
    <div class="progress-box" data-js-only hidden>
      <div><strong>Reading progress</strong><p id="progress-label" role="status">0 of ${publishedLessons.length} marked as read</p><p class="small">Reading completion counts available lessons only; it is not a mastery score. This browser stores only lesson IDs and your last visited lesson.</p></div>
      <progress id="reading-progress" value="0" max="${publishedLessons.length}" aria-labelledby="progress-label"></progress>
      <div class="actions"><button id="export-progress">Export reading progress</button><button id="reset-progress">Clear reading progress</button></div>
      <p class="small" data-progress-storage role="status"></p>
    </div>
    <div data-search-scope>${search('home-search')}
    <div class="chapter-grid">${chapters.map(chapter => `<article class="chapter-card" data-search-group><div class="chapter-heading"><div class="chapter-meta"><span class="eyebrow">Chapter ${chapter.number} · ${chapter.lessons.length} lessons</span>${statusBadge(chapter.status)}</div><h3><a href="${chapterHref('./', chapter)}" data-chapter-link="${esc(chapter.id)}">${esc(chapter.title)}</a></h3>${chapter.status === 'published' ? `<p>${esc(chapter.description)}</p>` : '<p class="small">Outline only · Lessons coming soon</p>'}</div><ol class="lesson-list">${lessonRows('./', chapter)}</ol></article>`).join('\n')}</div></div>
  </section>
  <section id="method" class="wrap section notes-grid">
    <article><h2>How to read the evidence</h2><p>Each lesson distinguishes established mechanisms, supported findings, mixed or limited evidence, and hypotheses or illustrations. These are editorial descriptions, not clinical GRADE ratings. Claim-linked research notes identify what a source supports and what it cannot establish. Each published chapter has an independent AI-assisted scientific editorial review. <a href="https://github.com/snowch/human-biochemistry-lab/blob/main/docs/editorial.md">Read the review protocol</a> (external).</p><p>A mathematical model helps you explore an idea. It is not a measurement of your body or a forecast of your own response. An increase in a reported feeling does not by itself show a change in a particular chemical.</p></article>
    <article><h2>Your learning stays yours</h2><p>There is no account, analytics or server-side storage of observations. The course may store reading progress locally; use the export or clear controls above. Optional lesson notes remain on the current page only and are not included in reading progress exports.</p><p>Local browser storage is not encrypted by this course. If you use a shared browser, others with that profile may see your reading progress.</p></article>
    ${draftNote}
  </section>
</main>`;

function sidebar(base, chapterId, lessonId = '') {
  return `<aside class="sidebar"><details id="contents-panel" open>
    <summary>Course contents</summary>
    <nav aria-label="Course contents" data-search-scope>${search('lesson-search')}
    ${chapters.map(chapter => `<details class="side-chapter" data-search-group${chapter.id === chapterId || chapter.status === 'published' ? ' open' : ''}><summary><span class="side-chapter-title"><span class="small">Chapter ${chapter.number}</span>${esc(chapter.title)} ${statusBadge(chapter.status)}</span></summary><a class="outline-link" href="${chapterHref(base, chapter)}" data-chapter-link="${esc(chapter.id)}"${chapter.id === chapterId && !lessonId ? ' aria-current="page"' : ''}>Chapter outline →</a><ol class="lesson-list">${lessonRows(base, chapter, lessonId)}</ol></details>`).join('\n')}
    <a class="small" href="${base}#method">How to read the evidence</a>
    </nav>
  </details></aside>`;
}
function choices(options, name, checks = false) {
  return options.map((option, i) => `<label class="choice"><input type="radio" name="${name}" value="${i}"${checks ? ` data-feedback="${esc(option.feedback)}"` : ''}><span>${esc(checks ? option.text : option)}</span></label>`).join('\n');
}
function prediction(lesson) {
  return `<section id="prediction" class="lesson-section task-card">
    <p class="eyebrow">01 · Predict</p><h2>What do you expect?</h2>
    <p>${esc(lesson.prediction.prompt)}</p>
    <div data-js-only hidden><fieldset><legend class="visually-hidden">Choose an optional prediction</legend>${choices(lesson.prediction.options, 'prediction')}</fieldset>
    <p class="small" id="prediction-status" role="status">An optional prediction to compare with the model, not a graded response.</p></div>
    <noscript><ol>${lesson.prediction.options.map(option => `<li>${esc(option)}</li>`).join('')}</ol><p>Choose a prediction in your head, then compare against the worked example.</p></noscript>
  </section>`;
}
function fallbackLab() {
  return `<div class="model-fallback"><p>Worked example • conceptual, dimensionless model</p>
    <p>With signal index 4, half-saturation index 2, and available receptor indices 8 and 3:</p>
    <table><caption>Example values (arbitrary model units, not real concentrations)</caption><thead><tr><th scope="col">Quantity</th><th scope="col">Target A</th><th scope="col">Target B</th></tr></thead><tbody>
    <tr><th scope="row">Fractional occupancy</th><td>66.7%</td><td>66.7%</td></tr>
    <tr><th scope="row">Response index</th><td>5.33</td><td>2.00</td></tr></tbody></table>
    <p>Both targets experience the same signal and have the same occupied fraction; the model response is larger in A because more receptors are available. These are mathematical indices, not biological predictions. JavaScript enables adjustable controls.</p>
  </div>`;
}
// Each paper path reproduces the comparisons asked for by its lesson, using
// the same calculation and rounding as the interactive lab.
const feedbackCases = {
  'homeostasis': [
    ['upward-off', 'Upward disturbance, no feedback in B', { strength: 'off', delay: 0 }],
    ['downward-off', 'Downward disturbance, no feedback in B', { disturbance: -4, strength: 'off', delay: 0 }],
  ],
  'negative-feedback': [
    ['upward-strong', 'Upward disturbance, strong feedback in B', { strength: 'strong', delay: 0 }],
    ['upward-weak', 'Upward disturbance, weak feedback in B', { strength: 'weak', delay: 0 }],
    ['downward-weak', 'Downward disturbance, weak feedback in B', { disturbance: -4, strength: 'weak', delay: 0 }],
  ],
  'delays-and-changing-baselines': [
    ['strong-no-delay', 'Strong feedback in B, no delay', { strength: 'strong', delay: 0 }],
    ['strong-delayed', 'Strong feedback in B, delay of two steps', { strength: 'strong', delay: 2 }],
    ['strong-upward-reference', 'Strong feedback in B, no delay, upward reference change', { strength: 'strong', delay: 0, referenceChange: 2 }],
  ],
  'adaptation-and-recovery': [
    ['unchanged-reference', 'Weak feedback in B, unchanged reference', { strength: 'weak', delay: 0 }],
    ['downward-reference', 'Weak feedback in B, downward reference change', { strength: 'weak', delay: 0, referenceChange: -2 }],
    ['downward-reference-off', 'No feedback in B, downward reference change', { strength: 'off', delay: 0, referenceChange: -2 }],
  ],
};
function fallbackFeedbackLab(lesson) {
  const cases = feedbackCases[lesson.id] ?? [['default', 'Default comparison', {}]];
  const selectedSteps = new Set([0, 3, 4, 6, 7, 8, 9, 12, 13, 24]);
  const numericCell = value => `<td>${esc(formatIndex(value))}</td>`;
  return `<div class="model-fallback" data-feedback-fallback>
    <p>Worked comparisons • conceptual, dimensionless feedback model</p>
    <p>If the interactive controls are unavailable, use these computed tables in their place. A always uses weak feedback with no delay. Both scenarios share the disturbance at step 3 and the reference, initially 0. All levels, disturbances and reference values are arbitrary model indices; steps are not real time.</p>
    ${cases.map(([id, title, override], index) => {
      const { settings, rows } = compareFeedback({ ...resetFeedback(), ...override });
      const selected = rows.filter(row => selectedSteps.has(row.step));
      const signed = value => value > 0 ? '+' + value : String(value);
      return `<details data-feedback-fallback-case="${esc(id)}" data-feedback-settings="${esc(JSON.stringify(settings))}"${index === 0 ? ' open' : ''}>
        <summary>Case ${index + 1}: ${esc(title)}</summary>
        <p class="small">B feedback: ${esc(settings.strength)} · B delay: ${settings.delay} steps · Shared disturbance: ${signed(settings.disturbance)} · ${settings.referenceChange === 0 ? 'Reference unchanged' : 'Reference changes to ' + signed(settings.referenceChange) + ' at step 12'}.</p>
        <table><caption>Selected computed steps (rounded to two decimal places)</caption><thead><tr><th scope="col">Step</th><th scope="col">Reference</th><th scope="col">Disturbance</th><th scope="col">A</th><th scope="col">B</th></tr></thead><tbody>
        ${selected.map(row => `<tr data-feedback-fallback-step="${row.step}"><th scope="row">${row.step}</th>${numericCell(row.reference)}${numericCell(row.disturbance)}${numericCell(row.A)}${numericCell(row.B)}</tr>`).join('')}
        </tbody></table>
      </details>`;
    }).join('')}
    <p>Compare the cases using the lesson's prompt. These values are calculated from an illustrative feedback rule, not actual hormone levels, a person's response or a clinical prediction. JavaScript enables changing the settings and seeing every step.</p>
  </div>`;
}
function lab(lesson) {
  if (lesson.lab.kind === 'feedback') {
    return `<section id="investigation" class="lesson-section">
      <p class="eyebrow">02 · Explore</p><h2>Feedback loop explorer</h2><p>${esc(lesson.lab.prompt)}</p>
      <div data-feedback-lab data-lesson-id="${esc(lesson.id)}">${fallbackFeedbackLab(lesson)}</div>
    </section>`;
  }
  if (lesson.lab.kind !== 'receptor') throw new Error('Unknown lab: ' + lesson.lab.kind);
  return `<section id="investigation" class="lesson-section">
    <p class="eyebrow">02 · Explore</p><h2>Receptor explorer</h2><p>${esc(lesson.lab.prompt)}</p>
    <div data-receptor-lab data-lesson-id="${esc(lesson.id)}">${fallbackLab()}</div>
  </section>`;
}
const readingLinks = reading => reading.map(item => `<li><a href="${externalURL(item.url)}">${esc(item.label)}</a> <span class="small">(external)</span></li>`).join('');
function evidenceCards(lesson) {
  return lesson.evidence.map((id, index) => {
    const entry = evidenceById.get(id);
    if (!entry) throw new Error('Unknown evidence ID ' + id);
    return `<article class="evidence-card" id="evidence-${esc(id)}">
      <h3>Evidence ${index + 1} · ${esc(entry.category)}</h3>
      <p>${esc(entry.claim)}</p>
      <p><a href="${externalURL(entry.source.url)}">${esc(entry.source.title)}</a> · ${esc(entry.source.authors)} · ${esc(entry.source.year)}</p>
      <dl><div><dt>Design / source type</dt><dd>${esc(entry.design)}</dd></div>
      <div><dt>Population / scope</dt><dd>${esc(entry.population)}</dd></div>
      <div><dt>Outcome type</dt><dd>${esc(entry.outcomeType)}</dd></div>
      <div><dt>Limits</dt><dd>${esc(entry.limitations)}</dd></div>
      <div><dt>Date checked / review status</dt><dd>${esc(entry.dateChecked)} · ${esc(entry.reviewStatus)}</dd></div></dl>
      </article>`;
  }).join('\n');
}
function independentCheck(lesson) {
  return `<section id="check" class="lesson-section task-card"><p class="eyebrow">04 · Check</p><h2>Try a new case</h2>
    <p>${esc(lesson.check.prompt)}</p>
    <form id="check-form" data-correct-index="${lesson.check.correctIndex}" data-js-only hidden>
      <fieldset><legend class="visually-hidden">Choose your answer</legend>${choices(lesson.check.options, 'check', true)}</fieldset>
      <button class="primary" type="submit">Check my answer</button><p class="feedback" id="check-feedback" role="status"></p>
    </form>
    <noscript><ol>${lesson.check.options.map(option => `<li>${esc(option.text)}</li>`).join('')}</ol><details><summary>Reveal the explanation</summary><p><strong>Answer:</strong> ${esc(lesson.check.options[lesson.check.correctIndex].text)}</p><p>${esc(lesson.check.options[lesson.check.correctIndex].feedback)}</p></details></noscript>
  </section>`;
}
function lessonMain(lesson, index) {
  const base = '../../';
  const prev = publishedLessons[index - 1];
  const next = publishedLessons[index + 1];
  return `<div class="lesson-layout">
  ${sidebar(base, lesson.chapter.id, lesson.id)}
  <main id="main" tabindex="-1" class="lesson-main">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${base}">Course</a><span aria-hidden="true">›</span><a href="${chapterHref(base, lesson.chapter)}">${esc(lesson.chapter.title)}</a><span aria-hidden="true">›</span><span>Lesson ${esc(lesson.number)}</span></nav>
    <p class="eyebrow">Lesson ${esc(lesson.number)} · Educational draft</p>
    <h1>${esc(lesson.title)}</h1>
    <p class="lesson-question">${esc(lesson.question)}</p>
    <div class="outcome"><strong>Learning outcome</strong><p>${esc(lesson.outcome)}</p></div>
    <nav class="jump-nav" aria-label="On this page"><a href="#prediction">Predict</a><a href="#investigation">Explore</a><a href="#interpretation">Interpret</a><a href="#check">Check</a><a href="#evidence">Evidence</a></nav>
    <div class="intro"><p>${esc(lesson.intro)}</p></div>
    <section class="definition-block" aria-labelledby="definition-title"><h2 id="definition-title">Terms to know</h2><dl class="definitions">${lesson.definitions.map(({term, definition}) => `<div><dt>${esc(term)}</dt><dd>${esc(definition)}</dd></div>`).join('')}</dl></section>
    ${prediction(lesson)}${lab(lesson)}
    <section id="interpretation" class="lesson-section"><p class="eyebrow">03 · Interpret</p><h2>What do the results mean?</h2>${paragraphs(lesson.interpretation)}</section>
    ${lesson.sections.map(section => `<section class="lesson-section"><h2>${esc(section.heading)}</h2>${paragraphs(section.paragraphs)}${section.evidenceIds.length ? '<p class="citations">' + section.evidenceIds.map(id => sourceLink(id, lesson)).join(' ') + '</p>' : ''}</section>`).join('\n')}
    ${independentCheck(lesson)}
    <section class="takeaway"><h2>Key takeaway</h2><p>${esc(lesson.takeaway)}</p></section>
    <section id="evidence" class="lesson-section"><h2>Evidence and limitations</h2><p class="small">These sources support bounded claims, not personal predictions. Evidence categories are editorial descriptions, not clinical grades. AI-assisted scientific editorial review completed on ${esc(reviews.get(lesson.chapter.id).reviewedAt)} by an independent Codex agent. This is not qualified human scientific or medical approval. <a href="https://github.com/snowch/human-biochemistry-lab/blob/main/content/reviews/${esc(lesson.chapter.id)}.json">View the chapter review record</a> (external). External sources need internet access.</p>${evidenceCards(lesson)}</section>
    <section class="lesson-section"><h2>Further reading</h2><ul>${readingLinks(lesson.reading)}</ul></section>
    ${draftNote}
    <section class="notes" data-js-only hidden>
      <h2>Private notes (optional)</h2><label for="lesson-notes">What would you look for to test this idea?</label>
      <textarea id="lesson-notes" autocomplete="off" rows="4" aria-describedby="note-help"></textarea>
      <p id="note-help" class="small">Notes remain on this page in your current session. Leaving or reloading the page may clear them. Do not enter health results or identifying information. Notes are not exported or transmitted.</p>
    </section>
    <div class="read-mark" data-js-only hidden><label><input type="checkbox" id="mark-read"> Mark this lesson as read</label><span class="small">Reading completion, not assessment or mastery.</span><button id="export-progress" type="button">Export reading progress</button><p class="small" data-progress-storage role="status"></p></div>
    <nav class="pagination" aria-label="Lesson navigation">
      <a href="${prev ? href(base, prev) : base + '#course'}" rel="prev"><span>← Previous</span>${prev ? esc(prev.title) : 'Course contents'}</a>
      <a href="${next ? href(base, next) : base + '#course'}" rel="next"><span>Next →</span>${next ? esc(next.title) : 'Back to course contents'}</a>
    </nav>
  </main></div>`;
}
function chapterMain(chapter) {
  const base = '../../';
  const available = chapter.status === 'published';
  return `<div class="lesson-layout">
    ${sidebar(base, chapter.id)}
    <main id="main" tabindex="-1" class="lesson-main outline-main">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${base}">Course</a><span aria-hidden="true">›</span><span>Chapter ${chapter.number}</span></nav>
      <div class="chapter-meta"><p class="eyebrow">Chapter ${chapter.number} · Outline</p>${statusBadge(chapter.status)}</div>
      <h1>${esc(chapter.title)}</h1>
      ${available ? `<p class="lede">${esc(chapter.description)}</p>` : '<p class="lede">This chapter is planned. Its lesson titles are listed below; lesson content is not available yet.</p>'}
      <section aria-labelledby="chapter-lessons" class="chapter-card outline-card">
        <div class="chapter-heading"><h2 id="chapter-lessons">${available ? 'Available lessons' : 'Planned lessons'}</h2></div>
        <ol class="lesson-list">${lessonRows(base, chapter)}</ol>
      </section>
      <div class="actions"><a class="button secondary" href="${base}#course">Back to course contents</a>${available ? `<a class="button primary" href="${href(base, chapter.lessons[0])}">Start this chapter →</a>` : ''}</div>
    </main></div>`;
}
function plannedLessonMain(lesson) {
  const base = '../../';
  return `<div class="lesson-layout">
    ${sidebar(base, lesson.chapter.id, lesson.id)}
    <main id="main" tabindex="-1" class="lesson-main outline-main">
      <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${base}">Course</a><span aria-hidden="true">›</span><a href="${chapterHref(base, lesson.chapter)}">${esc(lesson.chapter.title)}</a><span aria-hidden="true">›</span><span>Lesson ${esc(lesson.number)}</span></nav>
      <div class="chapter-meta"><p class="eyebrow">Lesson ${esc(lesson.number)} · Outline</p>${statusBadge('planned')}</div>
      <h1>${esc(lesson.title)}</h1>
      <p class="lede">Coming soon. This lesson is planned; its content is not available yet.</p>
      <div class="actions"><a class="button secondary" href="${chapterHref(base, lesson.chapter)}">Back to chapter outline</a><a class="button secondary" href="${base}#course">Course contents</a></div>
    </main></div>`;
}
async function writePage(path, html) {
  const target = resolve(dist, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
}

// dist is generated from the current canonical content and assets.
await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, 'assets'), { recursive: true });
for (const filename of ['site.css','site.js','icon.svg','communication-diagram.svg','offline.js','receptor-lab.js','receptor-lab.css','receptor-model.mjs','feedback-lab.js','feedback-lab.css','feedback-model.mjs']) {
  await copyFile(resolve(root, 'src', filename), resolve(dist, 'assets', filename));
}
await writePage('index.html', layout({ base: './', title: 'Course overview',
  description: 'An original interactive introduction to chemical communication, behaviour and evidence.', main: homeMain, reviewed: true }));
for (const chapter of chapters) {
  await writePage('chapters/' + chapter.id + '/index.html', layout({
    base: '../../', title: 'Chapter ' + chapter.number + ': ' + chapter.title,
    description: chapter.description ?? 'Planned chapter outline', main: chapterMain(chapter),
    reviewed: chapter.status === 'published',
  }));
}
for (const lesson of lessons) {
  const available = lesson.chapter.status === 'published';
  await writePage('lessons/' + lesson.id + '/index.html', layout({
    base: '../../', title: lesson.title, description: available ? lesson.question : 'Planned lesson outline',
    lesson, main: available ? lessonMain(lesson, publishedLessons.indexOf(lesson)) : plannedLessonMain(lesson),
  }));
}
await writePage('.nojekyll', '');
await createOfflineManifest(dist);
console.log(`Built ${chapters.length} chapter outlines, ${publishedLessons.length} available lessons, ${plannedLessons.length} planned lesson outlines and the course overview in dist/.`);
