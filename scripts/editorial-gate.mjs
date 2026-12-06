// The review digest binds the exact scientific content and its implementation,
// not the reviewer identity. Approval must come from a separate editorial agent;
// generating a digest never approves a chapter.
import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = fileURLToPath(new URL('../', import.meta.url));
export const reviewerType = 'Independent Codex scientific editorial agent';

// These shared source files contain the conceptual model, learner-facing lab
// wording, diagrams and static scientific fallback. Any change intentionally
// invalidates every chapter report, even if only one chapter's lab is affected.
// Add future scientifically relevant model/lab files here when introducing them.
export const reviewSourcePaths = Object.freeze([
  'scripts/build.mjs',
  'scripts/worked-cases.mjs',
  'src/communication-diagram.svg',
  'src/receptor-lab.js',
  'src/receptor-model.mjs',
  'src/feedback-model.mjs',
  'src/feedback-lab.js',
]);

export async function readReviewSources(rootDir = defaultRoot) {
  return Object.fromEntries(await Promise.all(reviewSourcePaths.map(async path => [
    path, await readFile(resolve(rootDir, path), 'utf8'),
  ])));
}

const isText = value => typeof value === 'string' && value.trim().length > 0;
const isTextList = value => Array.isArray(value) && value.length > 0 && value.every(isText);
const isDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value + 'T00:00:00.000Z');
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};

// Canonical JSON avoids invalidation on JSON indentation or object-key ordering
// alone. Array order remains significant except where the records are explicitly
// sorted (the evidence registry is keyed by evidence ID).
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}

function chapterEvidence(chapter, evidence) {
  const lessonIds = new Set(chapter.lessons.map(lesson => lesson.id));
  return evidence.filter(entry => lessonIds.has(entry.lessonId))
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Bind the full chapter, all its evidence records, and exact scientific source
 * text. Input evidence can be the full-course registry or the chapter subset.
 * The chapter/report JSON is never rewritten here.
 */
export function computeReviewDigest(chapter, evidence, sources) {
  if (chapter?.status !== 'published') {
    throw new Error('Only published chapters can have a scientific editorial review digest.');
  }
  const reviewedSources = {};
  for (const path of reviewSourcePaths) {
    if (typeof sources?.[path] !== 'string') throw new Error('Missing scientific review source: ' + path);
    reviewedSources[path] = sources[path];
  }
  const payload = canonical({
    schema: 'human-biochemistry-lab:scientific-editorial-review:v1',
    chapter,
    evidence: chapterEvidence(chapter, evidence),
    sources: reviewedSources,
  });
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

/**
 * Validate an independently authored report against current reviewed inputs.
 * The gate checks integrity and completeness, not the research or authorship itself.
 */
export function validateReport(chapter, evidence, sources, report) {
  const name = 'Scientific editorial review for ' + (chapter?.id ?? '(unknown chapter)');
  if (chapter?.status !== 'published') {
    return [name + ': only published chapters can receive scientific editorial approval'];
  }
  const errors = [];
  const require = (condition, message) => { if (!condition) errors.push(name + ': ' + message); };
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return [name + ': missing or invalid review report (content/reviews/' + chapter.id + '.json)'];
  }
  require(report.chapterId === chapter.id, 'chapterId must match the chapter');
  require(report.reviewer === reviewerType, 'reviewer must be "' + reviewerType + '"');
  require(isDate(report.reviewedAt), 'reviewedAt must be a valid ISO calendar date (YYYY-MM-DD)');
  require(report.decision === 'approve', 'decision must be approve; rejected or draft reports cannot publish');
  require(typeof report.contentDigest === 'string' && /^[a-f0-9]{64}$/.test(report.contentDigest), 'contentDigest must be a lowercase SHA-256 hex string');
  require(report.contentDigest === computeReviewDigest(chapter, evidence, sources),
    'contentDigest is missing or stale; the current scientific content or implementation needs a fresh independent review');

  const verifyCoverage = (field, idField, expectedIds, validate) => {
    const records = report[field];
    require(Array.isArray(records), field + ' must be an array');
    if (!Array.isArray(records)) return;
    const seen = new Set();
    const expected = new Set(expectedIds);
    for (const record of records) {
      const id = record?.[idField];
      require(isText(id) && expected.has(id), field + ': unknown ' + idField + ' ' + String(id));
      require(!seen.has(id), field + ': duplicate ' + idField + ' ' + String(id));
      seen.add(id);
      validate(record, field + '[' + String(id) + ']');
    }
    for (const id of expected) require(seen.has(id), field + ': missing ' + idField + ' ' + id);
  };

  verifyCoverage('claims', 'id', chapterEvidence(chapter, evidence).map(entry => entry.id),
    (entry, label) => {
      require(entry?.assessment === 'supported', label + ': assessment must be supported');
      require(isText(entry?.sourceLocation), label + ': missing sourceLocation');
      require(isText(entry?.notes), label + ': missing notes');
    });
  verifyCoverage('lessonFindings', 'lessonId', chapter.lessons.map(lesson => lesson.id),
    (entry, label) => require(isText(entry?.notes), label + ': missing notes'));
  require(isText(report.modelNotes), 'missing modelNotes');
  require(Array.isArray(report.findings), 'findings must be an array');
  if (Array.isArray(report.findings)) {
    for (const [index, finding] of report.findings.entries()) {
      const label = 'findings[' + index + ']';
      require(isText(finding?.severity), label + ': missing severity');
      require(isText(finding?.location), label + ': missing location');
      require(isText(finding?.detail), label + ': missing detail');
      require(isText(finding?.recommendation), label + ': missing recommendation');
      if (!['info', 'note'].includes(finding?.severity)) {
        require(isText(finding?.resolution), label + ': approved reports require a resolution for non-informational findings');
      }
    }
  }
  require(isText(report.limitations) || isTextList(report.limitations), 'limitations must contain nonempty text notes');
  return errors;
}

export async function validateReports(chapters, evidence, { rootDir = defaultRoot } = {}) {
  // The caller must validate the complete content schema before this review
  // gate. Only explicit planned records are exempt from report requirements.
  if (!Array.isArray(chapters)) return ['Scientific editorial review: invalid chapter list'];
  const errors = chapters.filter(chapter => !['planned', 'published'].includes(chapter?.status))
    .map(chapter => 'Scientific editorial review for ' + (chapter?.id ?? '(unknown chapter)') +
      ': invalid chapter status (must be planned or published)');
  if (errors.length) return errors;
  // A planned chapter must have no review report at all, even an unread
  // or malformed one. Planned metadata cannot imply scientific approval.
  for (const chapter of chapters.filter(chapter => chapter.status === 'planned')) {
    if (typeof chapter.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(chapter.id)) {
      errors.push('Scientific editorial review: invalid planned chapter ID');
      continue;
    }
    const path = 'content/reviews/' + chapter.id + '.json';
    try {
      await lstat(resolve(rootDir, path));
      errors.push('Scientific editorial review for ' + chapter.id +
        ': planned chapters must not have a review report (' + path + ')');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        errors.push('Scientific editorial review for ' + chapter.id +
          ': could not check for a prohibited planned review report (' + path + '): ' + error.message);
      }
    }
  }
  if (errors.length) return errors;
  const published = chapters.filter(chapter => chapter.status === 'published');
  if (!published.length) return errors;
  let sources;
  try {
    sources = await readReviewSources(rootDir);
  } catch (error) {
    return ['Scientific editorial review: failed to load reviewed source files: ' + error.message];
  }
  for (const chapter of published) {
    const path = 'content/reviews/' + chapter.id + '.json';
    try {
      const report = JSON.parse(await readFile(resolve(rootDir, path), 'utf8'));
      errors.push(...validateReport(chapter, evidence, sources, report));
    } catch (error) {
      errors.push('Scientific editorial review for ' + chapter.id + ': ' +
        (error.code === 'ENOENT' ? 'missing independent report (' + path + ')' : 'invalid report (' + path + '): ' + error.message));
    }
  }
  return errors;
}

// Read-only digest tool for reviewers. Deliberately has no approval or report
// generation command. Run from the repository directory.
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, id, ...rest] = process.argv.slice(2);
  if (command !== 'digest' || !id || rest.length) {
    console.error('Usage: node scripts/editorial-gate.mjs digest <chapter-id>');
    process.exitCode = 1;
  } else {
    try {
      const contentDir = resolve(defaultRoot, 'content');
      const paths = (await readdir(contentDir)).filter(path => /^chapter-\d+\.json$/.test(path));
      const chapters = await Promise.all(paths.map(path => readFile(resolve(contentDir, path), 'utf8').then(JSON.parse)));
      const evidence = JSON.parse(await readFile(resolve(contentDir, 'evidence.json'), 'utf8'));
      const chapter = chapters.find(chapter => chapter.id === id);
      if (!chapter) throw new Error('Unknown chapter: ' + id);
      if (chapter.status !== 'published') throw new Error('Cannot generate a scientific editorial review digest for non-published chapter: ' + id);
      const sources = await readReviewSources();
      console.log(computeReviewDigest(chapter, evidence, sources));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
