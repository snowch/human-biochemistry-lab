/**
 * Generate useful static reading pages, progressively enhanced by local modules.
 * All links are page-relative so the same artifact works at a GitHub Pages subpath.
 */
import { readFile, writeFile, mkdir, rm, copyFile, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOfflineManifest } from './offline-manifest.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = resolve(root, 'dist');
const readJSON = async path => JSON.parse(await readFile(resolve(root, path), 'utf8'));
const chapterFiles = (await readdir(resolve(root, 'content')))
  .filter(name => /^chapter-\d+\.json$/.test(name));
const chapters = (await Promise.all(chapterFiles.map(name => readJSON('content/' + name))))
  .sort((a, b) => a.number - b.number);
const entries = await readJSON('content/evidence.json');
const evidenceById = new Map(entries.map(entry => [entry.id, entry]));
const lessons = chapters.flatMap(chapter => chapter.lessons.map((lesson, index) => ({
  ...lesson,
  chapter,
  number: chapter.number + '.' + (index + 1),
})));
if (lessons.length === 0) throw new Error('No lessons to build');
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
const paragraphs = values => values.map(value => '<p>' + esc(value) + '</p>').join('\n');
const sourceLink = (id, lesson) => {
  const entry = evidenceById.get(id);
  if (!entry) throw new Error('Unknown evidence ID ' + id);
  return '<a class="citation" href="#evidence-' + esc(id) + '">Evidence ' + (lesson.evidence.indexOf(id) + 1) + '</a>';
};
const lessonSearch = lesson => [lesson.number, lesson.title, lesson.question, lesson.outcome,
  lesson.chapter.title, ...lesson.definitions.map(d => d.term)].join(' ');
const lessonRows = (base, chapter, currentId = '') => chapter.lessons.map(lesson => {
  const full = lessons.find(item => item.id === lesson.id);
  return `<li data-search-item data-search-text="${esc(lessonSearch(full))}">
    <a class="lesson-row" data-lesson-link="${esc(full.id)}" href="${href(base, full)}"${full.id === currentId ? ' aria-current="page"' : ''}>
      <span class="lesson-number">${esc(full.number)}</span>
      <span>${esc(full.title)}</span>
      <span class="read-indicator" data-read-indicator="${esc(full.id)}" hidden>Read</span>
      ${currentId ? '' : '<span class="row-arrow" aria-hidden="true">→</span>'}
    </a>
  </li>`;
}).join('\n');

const offline = `<details id="offline" class="offline"><summary>Offline access <span id="offline-badge"></span></summary><p id="offline-status" role="status" aria-live="polite">Offline access requires JavaScript and a supported browser.</p><progress id="offline-progress" hidden></progress><p class="actions"><button type="button" id="offline-save" disabled>Save offline copy</button> <button type="button" id="offline-check" disabled>Check for updates</button> <button type="button" id="offline-remove" disabled>Remove offline copy</button> <button type="button" id="offline-reload" hidden>Reload saved course</button></p><small>Core lessons and assets only. Research links require internet. Removing this copy does not clear reading progress.</small></details>`;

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
const footer = base => `<footer class="site-footer">
  <div>${offline}</div>
  <div class="foot-links"><a href="${base}">Course home</a> <a href="https://github.com/snowch/human-biochemistry-lab">Source on GitHub</a> <a href="https://snowch.github.io/labs/">Discover other labs</a></div>
  <p>Educational draft · No independent scientific or medical editorial approval yet.</p>
</footer>`;

function layout({ base, title, description, main, lesson }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(description)}"><meta name="course-version" content="{{OFFLINE_VERSION}}">
<title>${esc(title)} · Human Biochemistry Lab</title>
<link rel="icon" href="${base}assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="${base}assets/site.css">${lesson ? `<link rel="stylesheet" href="${base}assets/receptor-lab.css">` : ''}
<script type="module" src="${base}assets/site.js"></script><script type="module" src="${base}assets/offline.js"></script>${lesson?.lab.kind === 'receptor' ? `<script type="module" src="${base}assets/receptor-lab.js"></script>` : ''}
</head>
<body data-base="${base}" data-lesson-ids="${esc(lessons.map(l => l.id).join(' '))}"${lesson ? ` data-current-lesson="${esc(lesson.id)}"` : ''}>
${header(base)}
${main}
${footer(base)}
</body></html>\n`;
}

const search = id => `<div class="search" data-js-only hidden><label for="${id}">Search lessons</label><input id="${id}" data-search type="search" placeholder="e.g. receptors"><p class="small search-count" data-search-count role="status"></p></div>`;
const draftNote = `<aside class="notice"><strong>Educational preview</strong><p>For general learning, not diagnosis, treatment or advice about changing medication, supplements or hormone levels. Investigations here are fictional, mathematical models—not your own chemical measurements. For health concerns, seek qualified clinical advice. Content is awaiting independent scientific/medical editorial review.</p></aside>`;
const heroDiagram = `<figure class="hero-diagram">
  <div class="diagram-label">01 / Chemical communication</div>
  <svg viewBox="0 0 360 216" role="img" aria-labelledby="diagram-title diagram-desc">
    <title id="diagram-title">A conceptual signal and two target cells</title>
    <desc id="diagram-desc">A chemical signal travels from a sending cell to target cells. One target cell has a matching receptor and can respond; the other lacks a matching receptor. Shapes are symbols, not scale drawings.</desc>
    <rect x="13" y="74" width="90" height="70" rx="34" fill="#204b48" stroke="#7dcfbd" stroke-width="2"/>
    <rect x="258" y="20" width="88" height="70" rx="34" fill="#204b48" stroke="#7dcfbd" stroke-width="2"/>
    <rect x="258" y="128" width="88" height="70" rx="34" fill="#204b48" stroke="#7dcfbd" stroke-width="2"/>
    <path d="M112 109h44m28-11 55-39m-55 61 55 40" stroke="#9abeb7" stroke-width="2" stroke-dasharray="4 6" fill="none"/>
    <circle cx="172" cy="109" r="11" fill="#f3c977"/><circle cx="228" cy="63" r="8" fill="#f3c977"/><circle cx="228" cy="155" r="8" fill="#f3c977"/>
    <path d="M264 39h-15v9a10 10 0 0 1 0 20v9h15" stroke="#7dcfbd" stroke-width="3" fill="none"/>
    <path d="M265 142h-16v20l16 15" stroke="#7dcfbd" stroke-width="3" fill="none"/>
    <g fill="#f5fffc" text-anchor="middle" font-size="11" font-family="system-ui,sans-serif"><text x="58" y="106">Sending</text><text x="58" y="120">cell</text><text x="172" y="88">Signal</text><text x="303" y="52">Target A</text><text x="303" y="67">Can respond</text><text x="303" y="160">Target B</text><text x="303" y="175">No match</text></g>
  </svg>
  <figcaption>Symbolic diagram: a signal alone doesn't determine the response. The target cell matters.</figcaption>
</figure>`;

const homeMain = `<main id="main" tabindex="-1">
  <section class="hero wrap">
    <div><p class="eyebrow">Free interactive course · Chapter 1 preview</p>
      <h1>How your chemistry influences you, and how you influence it.</h1>
      <p class="lede">Explore the chemical messages that help regulate your body and brain. Learn to tell a plausible explanation from an outcome that was actually measured.</p>
      <div class="actions hero-actions"><a class="button primary" href="${href('./', lessons[0])}" data-start-resume>Start the course →</a><a class="button secondary" href="#course">Explore lessons</a></div>
      <p class="small">No biology background or coding needed · 8–15 minutes per lesson · No accounts</p>
    </div>${heroDiagram}
  </section>
  <section class="wrap method-row" aria-label="Learning approach"><strong>Learn by doing</strong><ol><li>Predict</li><li>Explore</li><li>Interpret</li><li>Check</li></ol></section>
  <section id="course" class="wrap section">
    <div class="section-heading"><p class="eyebrow">Course contents</p><h2>Start with chemical communication</h2><p>The course preview includes ${lessons.length} available lessons across ${chapters.length} chapter${chapters.length === 1 ? '' : 's'}. The wider curriculum is in development; only published lessons appear below.</p></div>
    <div class="progress-box" data-js-only hidden>
      <div><strong>Reading progress</strong><p id="progress-label" role="status">0 of ${lessons.length} marked as read</p><p class="small">Reading completion is not a mastery score. This browser stores only lesson IDs and your last visited lesson.</p></div>
      <progress id="reading-progress" value="0" max="${lessons.length}" aria-labelledby="progress-label"></progress>
      <div class="actions"><button id="export-progress">Export reading progress</button><button id="reset-progress">Clear reading progress</button></div>
      <p class="small" data-progress-storage role="status"></p>
    </div>
    <div data-search-scope>${search('home-search')}
    <div class="chapter-grid">${chapters.map(chapter => `<article class="chapter-card" data-search-group><div class="chapter-heading"><span class="eyebrow">Chapter ${chapter.number} · ${chapter.lessons.length} lessons</span><h3>${esc(chapter.title)}</h3><p>${esc(chapter.description)}</p></div><ol class="lesson-list">${lessonRows('./', chapter)}</ol></article>`).join('\n')}</div></div>
  </section>
  <section id="method" class="wrap section notes-grid">
    <article><h2>How to read the evidence</h2><p>Each lesson distinguishes established mechanisms, supported findings, mixed or limited evidence, and hypotheses or illustrations. These are editorial descriptions, not clinical GRADE ratings. Claim-linked research notes identify what a source supports and what it cannot establish.</p><p>A mathematical model helps you explore an idea. It is not a measurement of your body or a forecast of your own response. An increase in a reported feeling does not by itself show a change in a particular chemical.</p></article>
    <article><h2>Your learning stays yours</h2><p>There is no account, analytics or server-side storage of observations. The course may store reading progress locally; use the export or clear controls above. Optional lesson notes remain on the current page only and are not included in reading progress exports.</p><p>Local browser storage is not encrypted by this course. If you use a shared browser, others with that profile may see your reading progress.</p></article>
    ${draftNote}
  </section>
</main>`;

function sidebar(base, lesson) {
  return `<aside class="sidebar"><details id="contents-panel" open>
    <summary>Chapter contents</summary>
    <nav aria-label="Course contents" data-search-scope>${search('lesson-search')}
    ${chapters.map(chapter => `<section class="side-chapter" data-search-group><h2><span>Chapter ${chapter.number}</span>${esc(chapter.title)}</h2><ol class="lesson-list">${lessonRows(base, chapter, lesson.id)}</ol></section>`).join('\n')}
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
function lab(lesson) {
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
  const prev = lessons[index - 1];
  const next = lessons[index + 1];
  return `<div class="lesson-layout">
  ${sidebar(base, lesson)}
  <main id="main" tabindex="-1" class="lesson-main">
    <nav class="breadcrumbs" aria-label="Breadcrumb"><a href="${base}">Course</a><span aria-hidden="true">›</span><a href="${base}#course">${esc(lesson.chapter.title)}</a><span aria-hidden="true">›</span><span>Lesson ${esc(lesson.number)}</span></nav>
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
    <section id="evidence" class="lesson-section"><h2>Evidence and limitations</h2><p class="small">These sources support bounded claims, not personal predictions. Evidence categories are editorial descriptions, not clinical grades. Scientific/medical editorial review is outstanding. External sources need internet access.</p>${evidenceCards(lesson)}</section>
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
async function writePage(path, html) {
  const target = resolve(dist, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html);
}

// dist is generated from the current canonical content and assets.
await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, 'assets'), { recursive: true });
for (const filename of ['site.css','site.js','icon.svg','offline.js','receptor-lab.js','receptor-lab.css','receptor-model.mjs']) {
  await copyFile(resolve(root, 'src', filename), resolve(dist, 'assets', filename));
}
await writePage('index.html', layout({ base: './', title: 'Course overview',
  description: 'An original interactive introduction to chemical communication, behaviour and evidence.', main: homeMain }));
for (const [index, lesson] of lessons.entries()) {
  await writePage('lessons/' + lesson.id + '/index.html', layout({
    base: '../../', title: lesson.title, description: lesson.question, lesson, main: lessonMain(lesson, index),
  }));
}
await writePage('.nojekyll', '');
await createOfflineManifest(dist);
console.log(`Built ${lessons.length} lesson pages and course overview in dist/.`);
