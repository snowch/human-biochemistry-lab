import {expect, test} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const readingKey = 'human-biochemistry-lab:reading:v1';
const chapter1 = JSON.parse(await readFile(new URL('../../content/chapter-1.json', import.meta.url), 'utf8'));
const chapter2 = JSON.parse(await readFile(new URL('../../content/chapter-2.json', import.meta.url), 'utf8'));
const route = lesson => 'lessons/' + lesson.id + '/';
const allLessons = [...chapter1.lessons, ...chapter2.lessons];
const checked = (page, index) => page.locator(`input[name="check"][value="${index}"]`);
const prediction = (page, index) => page.locator(`input[name="prediction"][value="${index}"]`);
const wrongIndex = lesson => lesson.check.options.findIndex((_, index) => index !== lesson.check.correctIndex);

async function exportReading(page) {
  const tools = page.locator('#reading-tools');
  if (!(await tools.evaluate(element => element.open))) await tools.locator('summary').click();
  const pending = page.waitForEvent('download');
  await page.locator('#export-progress').click();
  const download = await pending;
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

for (const lesson of [chapter1.lessons[0], chapter2.lessons[0]]) {
  test(`${lesson.id}: current choice requires explicit checking, including keyboard selection`, async ({page}) => {
    await page.goto(route(lesson));
    const form = page.locator('#check-form');
    const button = form.getByRole('button', {name:'Check my answer'});
    const feedback = page.locator('#check-feedback');
    const wrong = wrongIndex(lesson);
    const correct = lesson.check.correctIndex;

    await button.click();
    await expect(feedback).toHaveText('Choose an answer first, then check it.');
    await expect(feedback).toHaveAttribute('data-status', 'prompt');
    await checked(page, wrong).check();
    await expect(feedback).toContainText('Choose Check my answer');
    await button.click();
    await expect(feedback).toHaveAttribute('data-status', 'incorrect');
    await expect(feedback).toContainText(lesson.check.options[wrong].feedback);

    await checked(page, correct).check();
    await expect(feedback).toHaveAttribute('data-status', 'prompt');
    await expect(feedback).not.toContainText(lesson.check.options[wrong].feedback);
    await button.click();
    await expect(feedback).toHaveAttribute('data-status', 'correct');
    await expect(feedback).toContainText(lesson.check.options[correct].feedback);

    await checked(page, wrong).focus();
    await checked(page, wrong).press('Space');
    await expect(checked(page, wrong)).toBeChecked();
    await expect(feedback).toHaveAttribute('data-status', 'prompt');
    await expect(feedback).not.toContainText(lesson.check.options[correct].feedback);
    await button.click();
    await expect(feedback).toHaveAttribute('data-status', 'incorrect');
  });
}

test('per-tab non-personal predictions and checked answers survive normal lesson navigation, without private notes', async ({page, context}) => {
  const lesson=chapter2.lessons[1];
  const next=chapter2.lessons[2];
  const wrong=wrongIndex(lesson);
  await page.goto(route(lesson));
  await prediction(page, 1).check();
  await checked(page, wrong).check();
  await page.locator('#check-form').getByRole('button', {name:'Check my answer'}).click();
  await expect(page.locator('#check-feedback')).toHaveAttribute('data-status', 'incorrect');
  const notes=page.locator('#lesson-notes');
  await notes.evaluate(element => {const details=element.closest('details'); if(details) details.open=true;});
  await notes.fill('private fixture note must not be persisted');

  await page.getByRole('navigation', {name:'Lesson navigation'}).getByRole('link', {name:new RegExp(next.title,'i')}).click();
  await expect(page.locator('input[name="prediction"]:checked')).toHaveCount(0);
  await expect(page.locator('input[name="check"]:checked')).toHaveCount(0);
  await page.getByRole('navigation', {name:'Lesson navigation'}).getByRole('link', {name:new RegExp(lesson.title,'i')}).click();
  await expect(prediction(page, 1)).toBeChecked();
  await expect(checked(page, wrong)).toBeChecked();
  await expect(page.locator('#check-feedback')).toContainText(lesson.check.options[wrong].feedback);
  await expect(page.locator('#check-feedback')).toHaveAttribute('data-status', 'incorrect');
  await expect(page.locator('#lesson-notes')).toHaveValue('');

  await checked(page, lesson.check.correctIndex).check();
  await page.reload();
  await expect(prediction(page, 1)).toBeChecked();
  await expect(checked(page, lesson.check.correctIndex)).toBeChecked();
  await expect(page.locator('#check-feedback')).toHaveAttribute('data-status', 'prompt');
  const choiceData=await page.evaluate(() => ({local:Object.entries(localStorage),tab:Object.entries(sessionStorage)}));
  expect(JSON.stringify(choiceData)).not.toContain('private fixture note');
  // Assert no checked correctness is saved for the new unchecked choice.
  const choice=choiceData.tab.find(([key])=>key.startsWith('human-biochemistry-lab:lesson-choices:v1:') && key.endsWith(':' + lesson.id));
  expect(JSON.parse(choice[1])).toMatchObject({prediction:'1',answer:String(lesson.check.correctIndex),checked:null});
  const freshTab=await context.newPage();
  await freshTab.goto(route(lesson));
  await expect(freshTab.locator('input[name="prediction"]:checked')).toHaveCount(0);
  await expect(freshTab.locator('input[name="check"]:checked')).toHaveCount(0);
  await freshTab.close();
  // Simulate a question/options change across releases: a mismatched stored
  // signature must never attach old checked feedback to changed content.
  await page.evaluate(key=>{
    const record=JSON.parse(sessionStorage.getItem(key));
    record.signature='older-question-fixture';
    sessionStorage.setItem(key,JSON.stringify(record));
  },choice[0]);
  await page.reload();
  await expect(page.locator('input[name="prediction"]:checked')).toHaveCount(0);
  await expect(page.locator('input[name="check"]:checked')).toHaveCount(0);
  await expect(page.locator('#check-feedback')).toHaveText('');
});

test('newer-release read IDs and last-visited ID survive older-release marking and export', async ({page}) => {
  const first=chapter1.lessons[0];
  const second=chapter1.lessons[1];
  const futureIds=['what-a-biomarker-measures','future-fixture-lesson'];
  await page.goto('./');
  await page.evaluate(({readingKey,first,futureIds})=>localStorage.setItem(readingKey, JSON.stringify({
    read:[first,...futureIds,'invalid/path',42,first],lastVisited:futureIds[1],
  })), {readingKey,first:first.id,futureIds});
  await page.goto(route(second));
  await page.locator('#mark-read').check();
  const expected={read:[first.id,...futureIds,second.id],lastVisited:futureIds[1]};
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),readingKey)).toEqual(expected);
  await page.locator('#mark-read').uncheck();
  expected.read.pop();
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),readingKey)).toEqual(expected);
  await page.goto('./');
  await expect(page.locator('#progress-label')).toHaveText(`1 of ${allLessons.length} marked as read`);
  const resume=await page.locator('[data-start-resume]').getAttribute('href');
  expect(allLessons.some(lesson=>resume.endsWith(`lessons/${lesson.id}/`))).toBeTruthy();
  expect(await exportReading(page)).toEqual({schema:readingKey,...expected});

  page.once('dialog', dialog=>dialog.dismiss());
  await page.locator('#reset-progress').click();
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),readingKey)).toEqual(expected);
  page.once('dialog', dialog=>{
    expect(dialog.message()).toContain('other course versions');
    return dialog.accept();
  });
  await page.locator('#reset-progress').click();
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),readingKey)).toEqual({read:[],lastVisited:null});
});

test('storage denial keeps reading warning and recovery export accessible', async ({page, context}) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage denied by fixture', 'SecurityError'); }
    });
  });
  const lesson=chapter1.lessons[0];
  await page.goto(route(lesson));
  const warning=page.locator('[data-progress-storage]');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('Browser storage is not available');
  await page.locator('#mark-read').check();
  await expect(page.locator('#reading-tools')).toHaveAttribute('open','');
  await expect(page.locator('#export-progress')).toBeVisible();
  expect(await exportReading(page)).toEqual({schema:readingKey,read:[lesson.id],lastVisited:lesson.id});
});

test('a failed progress write preserves the loaded record and new reading mark in recovery export', async ({page, context}) => {
  const lesson=chapter1.lessons[1];
  const seed={read:[chapter1.lessons[0].id,'future-fixture-lesson'],lastVisited:'future-fixture-lesson'};
  await context.addInitScript(({key,seed})=>{
    localStorage.setItem(key,JSON.stringify(seed));
    const originalSet=Storage.prototype.setItem;
    Storage.prototype.setItem=function(item,value) {
      if(this===localStorage && item===key) throw new DOMException('Quota denied by fixture','QuotaExceededError');
      return originalSet.call(this,item,value);
    };
  },{key:readingKey,seed});
  await page.goto(route(lesson));
  await page.locator('#mark-read').check();
  await expect(page.locator('[data-progress-storage]')).toContainText('Browser storage is not available');
  await expect(page.locator('#reading-tools')).toHaveAttribute('open','');
  expect(await exportReading(page)).toEqual({schema:readingKey,read:[...seed.read,lesson.id],lastVisited:seed.lastVisited});
  // Do not claim a persistence write succeeded or discard what was already saved.
  expect(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),readingKey)).toEqual(seed);
});

test('inline claim citations reveal source details and remain directly linkable', async ({page, browser}) => {
  const lesson=chapter1.lessons[0];
  await page.goto(route(lesson));
  const citation=page.locator('a[href^="#evidence-"]').first();
  const hash=await citation.getAttribute('href');
  const details=page.locator(hash);
  await expect(details).not.toHaveAttribute('open','');
  await citation.click();
  await expect(details).toHaveAttribute('open','');
  await expect(page).toHaveURL(new RegExp(hash + '$'));
  await page.goto(route(lesson)+hash);
  await expect(details).toHaveAttribute('open','');

  const noJS=await browser.newContext({javaScriptEnabled:false});
  try {
    const staticPage=await noJS.newPage();
    await staticPage.goto('http://127.0.0.1:4173/human-biochemistry-lab/'+route(lesson)+hash);
    await expect(staticPage.locator(hash).locator('summary')).toBeVisible();
    if (!(await staticPage.locator(hash).evaluate(element=>element.open))) {
      await staticPage.locator(hash).locator('summary').click();
    }
    await expect(staticPage.locator(hash)).toHaveAttribute('open','');
  } finally {
    await noJS.close();
  }
});
