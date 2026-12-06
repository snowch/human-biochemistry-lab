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

// Keep transition fixtures useful when this course grows: Chapter 2 metadata
// is reduced to planned fields even if it later becomes a complete chapter.
async function withPlannedChapter() {
  const {chapters,evidence} = await readContent();
  const index = chapters.findIndex(chapter => chapter.number === 2);
  const {id,number,title,lessons} = chapters[index];
  const planned = {id,number,title,status:'planned',lessons:lessons.map(({id,title}) => ({id,title}))};
  chapters[index] = planned;
  return {chapters,planned,evidence:evidence.filter(record => !planned.lessons.some(lesson => lesson.id === record.lessonId))};
}

const includesError = (errors,pattern) => assert.ok(errors.some(error=>pattern.test(error)), errors.join('\n'));

test('full curriculum has exactly 15 consecutive chapters, each with four lessons', async () => {
  const {chapters,evidence} = await readContent();
  assert.equal(chapters.length,15);
  assert.deepEqual(chapters.map(chapter=>chapter.number).sort((a,b)=>a-b),Array.from({length:15},(_,index)=>index+1));
  assert.equal(chapters.reduce((sum,chapter)=>sum+chapter.lessons.length,0),60);
  assert(chapters.every(chapter => ['planned','published'].includes(chapter.status)));
  const published=chapters.filter(chapter=>chapter.status==='published');
  const planned=chapters.filter(chapter=>chapter.status==='planned');
  assert.equal(published.length,2);
  assert.equal(published.reduce((sum,chapter)=>sum+chapter.lessons.length,0),8);
  assert.equal(planned.length,13);
  assert.equal(planned.reduce((sum,chapter)=>sum+chapter.lessons.length,0),52);
  assert.deepEqual(validateContent(chapters,evidence),[]);
});

test('published lessons accept receptor, concept and feedback typed worked comparisons only with a nonempty prompt', async () => {
  const {chapters,evidence}=await readContent();
  const receptor=chapters.find(chapter=>chapter.number===1).lessons;
  const feedback=chapters.find(chapter=>chapter.number===2).lessons;
  assert.deepEqual(receptor.map(lesson=>lesson.lab.kind),['receptor','concept','receptor','receptor']);
  assert(feedback.every(lesson=>lesson.lab.kind==='feedback'));
  assert.deepEqual(validateContent(chapters,evidence),[]);
  const lesson=feedback[0];
  for (const invalid of [
    {kind:'unknown',prompt:'Fixture prompt'},
    {kind:'Feedback',prompt:'Fixture prompt'},
    {kind:'feedback',prompt:'   '},
    {kind:'feedback'},
    {kind:'feedback',prompt:'Fixture prompt',unexpected:true},
    {prompt:'Fixture prompt'},
    null,
    [],
  ]) {
    lesson.lab=invalid;
    includesError(validateContent(chapters,evidence),/invalid lab/);
  }
});

test('explicit planned metadata is valid, unknown or absent status is not', async () => {
  const {chapters,planned,evidence} = await withPlannedChapter();
  assert.deepEqual(validateContent(chapters,evidence),[]);
  for (const status of ['draft','ready','',true,undefined]) {
    planned.status = status;
    includesError(validateContent(chapters,evidence),/invalid status/);
  }
});

test('planned chapters and lessons forbid all content beyond title and stable metadata', async () => {
  const {chapters,planned,evidence} = await withPlannedChapter();
  for (const [key,value] of [
    ['description','Extra prose'], ['evidence',[]], ['approved',true], ['model',{}],
  ]) {
    planned[key]=value;
    includesError(validateContent(chapters,evidence),/Chapter 2: planned records must contain only/);
    delete planned[key];
  }
  for (const [key,value] of [
    ['intro','Extra prose'], ['sections',[]], ['lab',{}], ['evidence',[]], ['check',{}], ['status','published'],
  ]) {
    planned.lessons[0][key]=value;
    includesError(validateContent(chapters,evidence),/Lesson .*: planned records must contain only/);
    delete planned.lessons[0][key];
  }
  assert.deepEqual(validateContent(chapters,evidence),[]);
});

test('claim registry rejects evidence assigned to planned lessons', async () => {
  const {chapters,planned,evidence} = await withPlannedChapter();
  evidence.push({...evidence[0],id:'planned-evidence-fixture',lessonId:planned.lessons[0].id});
  includesError(validateContent(chapters,evidence),/evidence is permitted only for published lessons/);
});

test('status-only promotion cannot bypass full published lesson requirements', async () => {
  const {chapters,planned,evidence} = await withPlannedChapter();
  planned.status='published';
  const errors=validateContent(chapters,evidence);
  includesError(errors,/Chapter 2: missing description/);
  includesError(errors,/missing definitions/);
  includesError(errors,/invalid lab/);
  includesError(errors,/missing evidence links/);
  includesError(errors,/invalid check/);
});

test('chapter and lesson IDs and chapter numbers remain unique across publication statuses', async () => {
  const {chapters,planned,evidence}=await withPlannedChapter();
  const first=chapters[0];
  planned.id=first.id;
  includesError(validateContent(chapters,evidence),/Chapters: duplicate/);
  planned.id='fixture-chapter-id';
  planned.number=first.number;
  includesError(validateContent(chapters,evidence),/Chapter numbers: duplicate/);
  planned.number=16;
  includesError(validateContent(chapters,evidence),/Chapter numbers must be consecutive/);
  planned.number=2;
  planned.lessons[0].id=first.lessons[0].id;
  includesError(validateContent(chapters,evidence),/Lessons: duplicate/);
  planned.lessons[0].id=first.id;
  includesError(validateContent(chapters,evidence),/Chapter and lesson IDs must be globally unique/);
  planned.lessons[0].id=42;
  includesError(validateContent(chapters,evidence),/Lesson 42: invalid ID/);
  includesError(validateContent(chapters.filter(chapter=>chapter!==planned),evidence),/Exactly 15 chapters required/);
});

test('malformed lesson collections cannot be interpreted as valid planned metadata', async () => {
  const {chapters,planned,evidence} = await withPlannedChapter();
  planned.lessons={};
  includesError(validateContent(chapters,evidence),/exactly four lessons required/);
  planned.lessons=[null,null,null,null];
  includesError(validateContent(chapters,evidence),/invalid lesson record/);
});
