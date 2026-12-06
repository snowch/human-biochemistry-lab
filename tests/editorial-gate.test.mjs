import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  computeReviewDigest, reviewSourcePaths, reviewerType, validateReport, validateReports,
} from '../scripts/editorial-gate.mjs';

// These toy records have no scientific claims, no real reviewer, and are never
// written to content/reviews in the repository. They test only structural gates.
const chapter = {
  id: 'fixture',
  title: 'Test chapter',
  lessons: [
    { id: 'l1', title: 'Test lesson 1', sections: [{ paragraphs: ['Test text'] }] },
    { id: 'l2', title: 'Test lesson 2' },
  ],
};
const evidence = [
  { id: 'e2', lessonId: 'l2', claim: 'Second test record' },
  { id: 'other', lessonId: 'different-chapter', claim: 'Other chapter test record' },
  { id: 'e1', lessonId: 'l1', claim: 'First test record' },
];
const sources = Object.fromEntries(reviewSourcePaths.map(path => [path, 'Fixture text for ' + path]));
const createReport = () => ({
  chapterId: chapter.id,
  reviewer: reviewerType,
  reviewedAt: '2026-01-01',
  decision: 'approve',
  contentDigest: computeReviewDigest(chapter, evidence, sources),
  claims: ['e1', 'e2'].map(id => ({
    id, assessment: 'supported', sourceLocation: 'Fixture source section', notes: 'Fixture source check',
  })),
  lessonFindings: ['l1', 'l2'].map(lessonId => ({ lessonId, notes: 'Fixture lesson check' })),
  modelNotes: 'Fixture model check',
  findings: [{
    severity: 'minor', location: 'Fixture location', detail: 'Fixture finding',
    recommendation: 'Fixture recommendation', resolution: 'Fixture resolution',
  }],
  limitations: 'Fixture limitation',
});
const validate = report => validateReport(chapter, evidence, sources, report);
const assertFails = (errors, pattern) => {
  assert.ok(errors.some(error => pattern.test(error)), JSON.stringify(errors));
};

test('complete report for the exact reviewed inputs passes structural checks', () => {
  const report = createReport();
  assert.match(report.contentDigest, /^[0-9a-f]{64}$/);
  assert.deepEqual(validate(report), []);
  report.limitations = ['Fixture first limitation', 'Fixture second limitation'];
  assert.deepEqual(validate(report), []);
  report.findings = [];
  assert.deepEqual(validate(report), []);
});

test('digest is deterministic for JSON key order and evidence registry order; unrelated chapter source records do not invalidate', () => {
  const expected = computeReviewDigest(chapter, evidence, sources);
  const reorderedChapter = { lessons: chapter.lessons.map(l => Object.fromEntries(Object.entries(l).reverse())), title: chapter.title, id: chapter.id };
  const reorderedEvidence = [...evidence].reverse().map(entry => Object.fromEntries(Object.entries(entry).reverse()));
  assert.equal(computeReviewDigest(reorderedChapter, reorderedEvidence, sources), expected);
  const changedOther = evidence.map(entry => entry.id === 'other' ? { ...entry, claim: 'Other chapter revised' } : entry);
  assert.equal(computeReviewDigest(chapter, changedOther, sources), expected);
});

test('stale report cannot approve changed lesson content, claim or scientific implementation', () => {
  const report = createReport();
  const changedChapter = structuredClone(chapter);
  changedChapter.lessons[0].sections[0].paragraphs[0] += ' edited';
  assertFails(validateReport(changedChapter, evidence, sources, report), /stale/);

  const changedEvidence = evidence.map(entry => entry.id === 'e1' ? { ...entry, claim: 'Changed claim' } : entry);
  assertFails(validateReport(chapter, changedEvidence, sources, report), /stale/);

  for (const path of reviewSourcePaths) {
    const changedSources = { ...sources, [path]: sources[path] + ' edited' };
    assertFails(validateReport(chapter, evidence, changedSources, report), /stale/);
  }
  assert.ok(reviewSourcePaths.includes('src/communication-diagram.svg'));
  const missingDiagram = { ...sources };
  delete missingDiagram['src/communication-diagram.svg'];
  assert.throws(() => computeReviewDigest(chapter, evidence, missingDiagram), /Missing scientific review source/);
});

test('reject missing, malformed, pending and rejected reports', () => {
  assertFails(validate(undefined), /missing or invalid review report/);
  assertFails(validate([]), /missing or invalid review report/);
  for (const decision of ['reject', 'request-changes', 'pending']) {
    assertFails(validate({ ...createReport(), decision }), /decision must be approve/);
  }
  assertFails(validate({ ...createReport(), reviewer: 'Other identity' }), /reviewer must/);
  assertFails(validate({ ...createReport(), reviewedAt: '2026-02-30' }), /valid ISO calendar date/);
  assertFails(validate({ ...createReport(), contentDigest: '' }), /contentDigest/);
});

test('reject incomplete or duplicate claim and lesson coverage and unsupported assessments', () => {
  let report = createReport();
  report.claims.pop();
  assertFails(validate(report), /claims: missing id e2/);

  report = createReport();
  report.claims.push({ ...report.claims[0] });
  assertFails(validate(report), /claims: duplicate id e1/);
  report.claims[0].id = 'other';
  assertFails(validate(report), /claims: unknown id other/);

  report = createReport();
  report.claims[0].assessment = 'unsupported';
  assertFails(validate(report), /assessment must be supported/);
  delete report.claims[0].sourceLocation;
  assertFails(validate(report), /missing sourceLocation/);
  report.claims[0].notes = '  ';
  assertFails(validate(report), /missing notes/);

  report = createReport();
  report.lessonFindings.pop();
  assertFails(validate(report), /lessonFindings: missing lessonId l2/);
  report.lessonFindings[0].notes = '';
  assertFails(validate(report), /missing notes/);
});

test('reject missing metadata, unresolved substantive findings and empty limitations', () => {
  let report = createReport();
  delete report.modelNotes;
  assertFails(validate(report), /missing modelNotes/);
  report = createReport();
  delete report.findings;
  assertFails(validate(report), /findings must be an array/);
  report = createReport();
  delete report.findings[0].resolution;
  assertFails(validate(report), /require a resolution/);
  report.findings[0].severity = 'info';
  assert.deepEqual(validate(report), []);
  delete report.findings[0].detail;
  assertFails(validate(report), /missing detail/);
  assertFails(validate({ ...createReport(), limitations: [] }), /limitations/);
});

test('disk gate requires a real file for each chapter and rejects unreadable, stale and rejected files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'hbl-gate-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const path of reviewSourcePaths) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), sources[path], 'utf8');
  }
  const path = join(dir, 'content/reviews/fixture.json');
  await mkdir(dirname(path), { recursive: true });
  const check = () => validateReports([chapter], evidence, { rootDir: dir });
  assertFails(await check(), /missing independent report/);

  await writeFile(path, '{broken');
  assertFails(await check(), /invalid report/);

  await writeFile(path, JSON.stringify({ ...createReport(), decision: 'reject' }));
  assertFails(await check(), /decision must be approve/);

  await writeFile(path, JSON.stringify(createReport()));
  assert.deepEqual(await check(), []);
  const otherChapter = { id: 'other-chapter', lessons: [{ id: 'different-chapter' }] };
  const both = await validateReports([chapter, otherChapter], evidence, { rootDir: dir });
  assertFails(both, /other-chapter: missing independent report/);
  await writeFile(join(dir, 'src/communication-diagram.svg'), 'changed fixture diagram');
  assertFails(await check(), /stale/);
  await rm(join(dir, 'src/communication-diagram.svg'));
  assertFails(await check(), /failed to load reviewed source files/);
});
