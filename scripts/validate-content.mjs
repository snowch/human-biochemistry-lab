import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateReports } from './editorial-gate.mjs';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const isSlug = v => typeof v === 'string' && slug.test(v);
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const labKinds = new Set(['receptor', 'feedback', 'concept']);
const isText = v => typeof v === 'string' && v.trim().length > 0;
const isList = (v, predicate) => Array.isArray(v) && v.length > 0 && v.every(predicate);
const isUrl = v => {
  try { return new URL(v).protocol === 'https:'; } catch { return false; }
};

export function validateContent(chapters, evidence, { expectedChapterCount = 15 } = {}) {
  const errors = [];
  const require = (condition, message) => { if (!condition) errors.push(message); };
  const textFields = (object, fields, label) => {
    for (const field of fields) require(isText(object?.[field]), label + ': missing ' + field);
  };
  const unique = (items, label) => require(new Set(items).size === items.length, label + ': duplicate IDs or values');
  const onlyFields = (object, fields, label) => {
    require(isObject(object) && Object.keys(object).length === fields.length &&
      fields.every(field => Object.hasOwn(object, field)),
    label + ': planned records must contain only ' + fields.join(', '));
  };
  const lessonIds = [];
  const publishedLessonIds = new Set();
  const chapterIds = [];
  const chapterNumbers = [];
  const used = new Map();
  const lessonRefs = new Map();
  require(Array.isArray(chapters) && chapters.length > 0, 'No chapters');
  require(Array.isArray(evidence) && evidence.length > 0, 'No evidence');
  if (!Array.isArray(chapters) || !Array.isArray(evidence)) return errors;
  require(chapters.length === expectedChapterCount, 'Exactly ' + expectedChapterCount + ' chapters required');
  require(chapters.some(chapter => chapter?.status === 'published'), 'At least one published chapter required');
  for (const chapter of chapters) {
    const name = 'Chapter ' + chapter?.number;
    require(isSlug(chapter?.id), name + ': invalid ID');
    require(Number.isInteger(chapter?.number) && chapter.number > 0, name + ': invalid chapter number');
    chapterIds.push(chapter?.id);
    chapterNumbers.push(chapter?.number);
    require(isObject(chapter), name + ': invalid chapter record');
    require(['planned', 'published'].includes(chapter?.status), name + ': invalid status (must be planned or published)');
    textFields(chapter, ['title'], name);
    if (chapter?.status === 'planned') {
      onlyFields(chapter, ['id','number','title','status','lessons'], name);
    } else if (chapter?.status === 'published') {
      textFields(chapter, ['description'], name);
    }
    require(Array.isArray(chapter?.lessons) && chapter.lessons.length === 4, name + ': exactly four lessons required');
    if (!Array.isArray(chapter?.lessons)) continue;
    for (const lesson of chapter.lessons) {
      const id = lesson?.id;
      const label = 'Lesson ' + id;
      lessonIds.push(id);
      require(isSlug(id), label + ': invalid ID');
      require(isObject(lesson), label + ': invalid lesson record');
      textFields(lesson,['title'],label);
      if (chapter.status === 'planned') {
        onlyFields(lesson, ['id','title'], label);
        continue;
      }
      if (chapter.status !== 'published' || !isObject(lesson)) continue;
      publishedLessonIds.add(id);
      textFields(lesson,['question','outcome','intro','takeaway'],label);
      require(isList(lesson.definitions, d => isText(d?.term) && isText(d?.definition)),label + ': missing definitions');
      require(isList(lesson.sections, s => isText(s?.heading) && isList(s?.paragraphs,isText) && Array.isArray(s?.evidenceIds) && s.evidenceIds.every(isText)),label + ': invalid sections');
      require(isText(lesson.prediction?.prompt) && isList(lesson.prediction?.options,isText) && lesson.prediction.options.length >= 2,label + ': invalid prediction');
      require(isObject(lesson.lab) && labKinds.has(lesson.lab.kind) && isText(lesson.lab.prompt) &&
        Object.keys(lesson.lab).length === 2 && Object.hasOwn(lesson.lab, 'kind') && Object.hasOwn(lesson.lab, 'prompt'),
        label + ': invalid lab (known kind and nonempty prompt required)');
      require(isList(lesson.interpretation,isText),label + ': missing interpretation');
      require(isList(lesson.evidence,isText),label + ': missing evidence links');
      require(isText(lesson.check?.prompt) && isList(lesson.check?.options,o => isText(o?.text) && isText(o?.feedback)) && lesson.check.options.length >= 2,label + ': invalid check');
      require(Number.isInteger(lesson.check?.correctIndex) && lesson.check.correctIndex >= 0 && lesson.check.correctIndex < (lesson.check?.options?.length ?? 0),label + ': invalid correctIndex');
      require(isList(lesson.reading,r => isText(r?.label) && isUrl(r?.url)),label + ': invalid further reading');
      if (Array.isArray(lesson.evidence)) {
        unique(lesson.evidence, label + ' evidence');
        lessonRefs.set(id,new Set(lesson.evidence));
        for (const ref of lesson.evidence) {
          require(!used.has(ref) || used.get(ref) === id,label + ': reused evidence ID ' + ref);
          used.set(ref,id);
        }
      }
      if (Array.isArray(lesson.sections)) for (const section of lesson.sections) {
        if (!Array.isArray(section?.evidenceIds)) continue;
        for (const ref of section.evidenceIds) {
          require(lessonRefs.get(id)?.has(ref),label + ': section links to undeclared evidence ' + ref);
        }
      }
    }
  }
  unique(chapterIds,'Chapters');
  unique(chapterNumbers,'Chapter numbers');
  const numbers = [...chapterNumbers].sort((a,b) => a-b);
  require(numbers.every((number,index) => number === index+1), 'Chapter numbers must be consecutive from 1');
  unique(lessonIds,'Lessons');
  require(!chapterIds.some(id => lessonIds.includes(id)), 'Chapter and lesson IDs must be globally unique');
  const ids = [];
  for (const item of evidence ?? []) {
    const id = item?.id;
    const label = 'Evidence ' + id;
    ids.push(id);
    require(isSlug(id),label + ': invalid ID');
    textFields(item,['id','lessonId','claim','category','design','population','outcomeType','limitations','dateChecked','reviewStatus'],label);
    require(['established mechanism','supported finding','mixed/limited evidence','hypothesis/illustration'].includes(item?.category),label + ': invalid evidence category');
    require(lessonIds.includes(item?.lessonId),label + ': unknown lesson');
    require(publishedLessonIds.has(item?.lessonId),label + ': evidence is permitted only for published lessons');
    require(used.get(id) === item?.lessonId,label + ': orphan or mismatched lesson reference');
    require(isText(item?.source?.title) && (isText(item?.source?.authors) || isList(item?.source?.authors,isText)) && (isText(item?.source?.year) || Number.isInteger(item?.source?.year)) && isUrl(item?.source?.url),label + ': invalid source metadata');
    require(/^\d{4}-\d{2}-\d{2}$/.test(item?.dateChecked ?? '') && Number.isFinite(Date.parse(item?.dateChecked)),label + ': invalid checked date');
  }
  unique(ids,'Evidence IDs');
  for (const id of used.keys()) require(ids.includes(id),'Unknown evidence reference ' + id);
  return errors;
}

export async function readContent() {
  const files = (await readdir('content')).filter(f=>/^chapter-\d+\.json$/.test(f))
    .sort((a,b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  const chapters = await Promise.all(files.map(f => readFile('content/' + f,'utf8').then(JSON.parse)));
  const evidence = JSON.parse(await readFile('content/evidence.json','utf8'));
  return { chapters, evidence };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const {chapters,evidence} = await readContent();
  const errors = validateContent(chapters,evidence);
  if (!errors.length) errors.push(...await validateReports(chapters,evidence));
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else {
    const published = chapters.filter(c => c.status === 'published');
    const planned = chapters.filter(c => c.status === 'planned');
    console.log('Validated ' + published.length + ' published chapter(s) (' + published.reduce((n,c)=>n+c.lessons.length,0) +
      ' lessons), ' + planned.length + ' planned chapter(s), ' + evidence.length +
      ' claim-linked evidence records and current independent scientific editorial reports for published chapters.');
  }
}
