import test from 'node:test';
import assert from 'node:assert/strict';
import { readContent, validateContent } from '../scripts/validate-content.mjs';

test('published lessons and claim registry pass schema', async () => {
  const {chapters,evidence} = await readContent();
  assert.deepEqual(validateContent(chapters,evidence),[]);
});
test('validator rejects dangling claims and bad question keys', async () => {
  const {chapters,evidence} = await readContent();
  chapters[0].lessons[0].evidence.push('missing-claim');
  chapters[0].lessons[0].check.correctIndex = 500;
  const errors = validateContent(chapters,evidence);
  assert(errors.some(e=>e.includes('Unknown evidence reference')));
  assert(errors.some(e=>e.includes('invalid correctIndex')));
});
test('validator rejects duplicate lessons and orphan evidence', async () => {
  const {chapters,evidence} = await readContent();
  chapters[0].lessons[1].id = chapters[0].lessons[0].id;
  evidence.push({...evidence[0],id:'unlinked'});
  const errors = validateContent(chapters,evidence);
  assert(errors.some(e=>e.includes('Lessons: duplicate')));
  assert(errors.some(e=>e.includes('orphan')));
});
