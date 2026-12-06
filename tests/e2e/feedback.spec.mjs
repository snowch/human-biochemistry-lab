import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync} from 'node:fs';
import {compareFeedback, resetFeedback, formatIndex} from '../../src/feedback-model.mjs';

const chapter = JSON.parse(readFileSync(new URL('../../content/chapter-2.json',import.meta.url),'utf8'));
const lessons = chapter.lessons;
const path = lesson => 'lessons/'+lesson.id+'/';

test('all four Biological regulation lessons have distinct active tasks and claim-linked evidence', async ({page}) => {
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  const prompts = new Set();
  for (const lesson of lessons) {
    expect((await page.goto(path(lesson))).status()).toBe(200);
    await expect(page.locator('main').getByRole('heading',{name:lesson.title,exact:true,level:1})).toBeVisible();
    await expect(page.locator('[data-feedback-lab]')).toHaveAttribute('data-feedback-mounted','true');
    await expect(page.locator('[data-receptor-lab]')).toHaveCount(0);
    await expect(page.getByText(lesson.lab.prompt,{exact:true})).toBeVisible();
    expect(prompts.has(lesson.lab.prompt)).toBeFalsy();
    prompts.add(lesson.lab.prompt);
    await page.locator('#prediction input[type=radio]').first().check();
    await expect(page.locator('#prediction-status')).toContainText('Prediction selected');
    const wrong=lesson.check.options.findIndex((_,i)=>i!==lesson.check.correctIndex);
    await page.getByRole('radio',{name:lesson.check.options[wrong].text,exact:true}).check();
    await page.getByRole('button',{name:'Check my answer'}).click();
    await expect(page.locator('#check-feedback')).toContainText(lesson.check.options[wrong].feedback);
    await page.getByRole('radio',{name:lesson.check.options[lesson.check.correctIndex].text,exact:true}).check();
    await page.getByRole('button',{name:'Check my answer'}).click();
    await expect(page.locator('#check-feedback')).toContainText(lesson.check.options[lesson.check.correctIndex].feedback);
    await expect(page.locator('#evidence .evidence-card')).toHaveCount(lesson.evidence.length);
    await expect(page.locator('#evidence')).toContainText('AI-assisted scientific editorial review completed on');
    await expect(page.locator('#evidence').getByRole('link',{name:'View the chapter review record'})).toHaveAttribute('href',/biological-regulation\.json$/);
  }
  expect(errors).toEqual([]);
});

test('feedback inputs change the plotted comparison and all 25 displayed rows agree with model', async ({page}) => {
  await page.goto(path(lessons[0]));
  const lab=page.locator('[data-feedback-lab]');
  await expect(lab).toHaveAttribute('data-feedback-mounted','true');
  const table=lab.locator('[data-feedback-table]');
  await table.locator('summary').click();
  async function assertRows(settings) {
    const {rows}=compareFeedback(settings);
    await expect(table.locator('[data-feedback-step]')).toHaveCount(rows.length);
    for (const {step} of rows) {
      const row=table.locator('[data-feedback-step="'+step+'"]');
      for (const key of ['A','B','reference','disturbance']) {
        await expect(row.locator('[data-feedback-value="'+key+'"]')).toHaveText(formatIndex(rows[step][key]));
      }
    }
  }
  const defaults=resetFeedback();
  await assertRows(defaults);
  const initialPlot=await lab.locator('[data-feedback-chart]').innerHTML();
  const off={...defaults,strength:'off',delay:0};
  await lab.locator('[data-feedback-input=strength]').selectOption('off');
  await lab.locator('[data-feedback-input=delay]').selectOption('0');
  await assertRows(off);
  expect(await lab.locator('[data-feedback-chart]').innerHTML()).not.toEqual(initialPlot);
  const changed={disturbance:-4,referenceChange:2,strength:'weak',delay:1};
  await lab.locator('[data-feedback-input=disturbance]').selectOption('-4');
  await lab.locator('[data-feedback-input=referenceChange]').selectOption('2');
  await lab.locator('[data-feedback-input=strength]').selectOption('weak');
  await lab.locator('[data-feedback-input=delay]').selectOption('1');
  await assertRows(changed);
  await lab.locator('[data-feedback-reset]').focus();
  await lab.locator('[data-feedback-reset]').press('Enter');
  for (const [key,value] of Object.entries(defaults)) await expect(lab.locator('[data-feedback-input="'+key+'"]')).toHaveValue(String(value));
  await assertRows(defaults);
  await expect(lab.locator('[data-feedback-summary]')).toBeVisible();
});

test('every non-JavaScript feedback case is computed from the same model', async ({browser}) => {
  const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:360,height:780}});
  let count=0;
  try {
    const page=await ctx.newPage();
    for (const lesson of lessons) {
      await page.goto('http://127.0.0.1:4173/human-biochemistry-lab/'+path(lesson));
      const fallback=page.locator('[data-feedback-fallback]');
      await expect(fallback).toBeVisible();
      await expect(fallback).toContainText('arbitrary model indices');
      const cases=fallback.locator('[data-feedback-fallback-case]');
      for(const section of await cases.all()) {
        count++;
        if(!(await section.evaluate(el=>el.open))) await section.locator('summary').click();
        const settings=JSON.parse(await section.getAttribute('data-feedback-settings'));
        const {rows}=compareFeedback(settings);
        for (const step of [0,3,4,6,7,8,9,12,13,24]) {
          const row=section.locator('[data-feedback-fallback-step="'+step+'"]');
          await expect(row.locator('td')).toHaveText(['reference','disturbance','A','B'].map(key=>formatIndex(rows[step][key])));
        }
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
      }
      await expect(page.locator('[data-feedback-input]')).toHaveCount(0);
    }
    expect(count).toBe(11);
  } finally {await ctx.close();}
});

for (const width of [360,800,1440]) {
  test('feedback explorer accessible and responsive at '+width+'px', async ({page}) => {
    await page.setViewportSize({width,height:900});
    if(width===800) await page.emulateMedia({colorScheme:'dark'});
    await page.goto(path(lessons[2]));
    const lab=page.locator('[data-feedback-lab]');
    await expect(lab).toHaveAttribute('data-feedback-mounted','true');
    const table=lab.locator('[data-feedback-table]');
    await table.locator('summary').click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
    const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(result.violations,JSON.stringify(result.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),null,2)).toEqual([]);
  });
}

test('published next links cross chapter boundaries and feedback lessons count toward reading progress', async ({page})=>{
  await page.goto('lessons/why-one-signal-has-many-effects/');
  await page.locator('a[rel=next]').click();
  await expect(page).toHaveURL(/lessons\/homeostasis\/$/);
  await page.getByLabel('Mark this lesson as read').check();
  await page.locator('a[rel=next]').click();
  await expect(page).toHaveURL(/lessons\/negative-feedback\/$/);
  await page.goto('./');
  await expect(page.locator('#progress-label')).toContainText('1 of 8');
  await page.locator('[data-start-resume]').click();
  await expect(page).toHaveURL(/lessons\/negative-feedback\/$/);
});
