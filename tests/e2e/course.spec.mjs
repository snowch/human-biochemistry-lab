import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';

const chapter = JSON.parse(readFileSync(new URL('../../content/chapter-1.json',import.meta.url),'utf8'));
const lessons = chapter.lessons;
const route = lesson => 'lessons/' + lesson.id + '/';

test('all four lessons deep-link at the project subpath and show their active tasks', async ({page}) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const external = [];
  const failed = [];
  page.on('response', response => { if(response.status() >= 400) failed.push(response.url()); });
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith('http://127.0.0.1:4173/')) external.push(request.url());
  });
  for (const lesson of lessons) {
    const response = await page.goto(route(lesson));
    expect(response.status()).toBe(200);
    await expect(page.getByRole('heading',{name:lesson.title,exact:true,level:1})).toBeVisible();
    await expect(page.getByText(lesson.prediction.prompt,{exact:true}).first()).toBeVisible();
    await expect(page.locator('[data-worked-case]')).toBeVisible();
    await expect(page.locator('#investigation input, #investigation select, #investigation [data-receptor-lab]')).toHaveCount(0);
    await expect(page.getByText(lesson.check.prompt,{exact:true}).first()).toBeVisible();
  }
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  expect(failed).toEqual([]);
});

test('transfer question explains correct and incorrect reasoning', async ({page}) => {
  const lesson = lessons[0];
  await page.goto(route(lesson));
  const wrong = lesson.check.options.findIndex((_, index)=>index!==lesson.check.correctIndex);
  await page.getByRole('radio',{name:lesson.check.options[wrong].text,exact:true}).check();
  await page.getByRole('button',{name:'Check my answer'}).click();
  await expect(page.locator('#check-feedback')).toContainText(lesson.check.options[wrong].feedback);
  await page.getByRole('radio',{name:lesson.check.options[lesson.check.correctIndex].text,exact:true}).check();
  await page.getByRole('button',{name:'Check my answer'}).click();
  await expect(page.locator('#check-feedback')).toContainText(lesson.check.options[lesson.check.correctIndex].feedback);
});

for (const viewport of [{width:360,height:780},{width:800,height:1100},{width:1440,height:900}]) {
  test('responsive and accessible course at ' + viewport.width + 'px', async ({page}) => {
    await page.setViewportSize(viewport);
    for (const path of ['./',route(lessons[0])]) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
      const results = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(results.violations, JSON.stringify(results.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),null,2)).toEqual([]);
    }
  });
}

test('static reading and lab explanation available without JavaScript', async ({browser}) => {
  const context = await browser.newContext({javaScriptEnabled:false});
  try {
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:4173/human-biochemistry-lab/'+route(lessons[0]));
    await expect(page.getByRole('heading',{name:lessons[0].title,level:1,exact:true})).toBeVisible();
    await expect(page.getByText(lessons[0].takeaway,{exact:true}).first()).toBeVisible();
    await expect(page.locator('[data-worked-case]')).toBeVisible();
    await expect(page.locator('[data-worked-case]')).toContainText('arbitrary numbers');
    await expect(page.locator('[data-worked-case]')).toContainText('5.33');
    await expect(page.getByRole('navigation',{name:'Lesson navigation'}).getByRole('link',{name:new RegExp(lessons[1].title,'i')})).toBeVisible();
  } finally {await context.close();}
});

test('start, navigate, mark progress, search, resume and export', async ({page}) => {
  await page.goto('./');
  await page.locator('[data-start-resume]').click();
  await expect(page).toHaveURL(new RegExp(lessons[0].id));
  await page.getByLabel('Mark this lesson as read').check();
  await page.reload();
  await expect(page.getByLabel('Mark this lesson as read')).toBeChecked();
  await page.getByRole('navigation',{name:'Lesson navigation'}).getByRole('link',{name:new RegExp(lessons[1].title,'i')}).click();
  await expect(page).toHaveURL(new RegExp(lessons[1].id));
  await page.goto('./');
  await expect(page.locator('#progress-label')).toContainText('1 of 8');
  await page.getByLabel('Search lessons').fill(lessons[3].title);
  await expect(page.locator('[data-search-item]').filter({hasText:lessons[3].title})).toBeVisible();
  await expect(page.locator('[data-search-item]').filter({hasText:lessons[0].title})).toBeHidden();
  await page.getByLabel('Search lessons').fill('');
  await page.locator('#reading-tools > summary').click();
  const download = page.waitForEvent('download');
  await page.getByRole('button',{name:'Export reading progress'}).click();
  expect((await download).suggestedFilename()).toMatch(/\.json$/);
  await page.locator('[data-start-resume]').click();
  await expect(page).toHaveURL(new RegExp(lessons[1].id));
});

test('receptor lab responds to keyboard controls and reset', async ({page}) => {
  await page.goto(route(lessons[2]));
  await page.locator('.optional-exploration > summary').click();
  const root = page.locator('[data-receptor-lab]');
  const signal = root.getByRole('slider',{name:/shared signal level/i});
  await expect(signal).toHaveValue('4');
  await signal.focus();
  await signal.press('Home');
  await expect(signal).toHaveValue('0');
  await expect(root.locator('[data-current=A-response]')).toHaveText('0.00');
  await expect(root.locator('[data-current=B-response]')).toHaveText('0.00');
  await signal.press('End');
  await expect(signal).toHaveValue('20');
  await expect(root.locator('[data-current=A-response]')).toHaveText('7.27');
  await expect(root.locator('[data-current=B-response]')).toHaveText('2.73');
  await root.getByRole('button',{name:'Reset model'}).click();
  await expect(signal).toHaveValue('4');
  await expect(root.getByRole('slider',{name:/tissue A/i})).toHaveValue('8');
  await expect(root.getByRole('slider',{name:/tissue B/i})).toHaveValue('3');
  await expect(root.locator('[data-current=A-response]')).toHaveText('5.33');
  await expect(root.locator('[data-current=B-response]')).toHaveText('2.00');
});

test('redrawn chemical communication illustration is visible, loaded and responsive', async ({page}) => {
  for (const width of [360, 800, 1440]) {
    await page.setViewportSize({width,height:900});
    await page.goto('./');
    const diagram = page.getByRole('img',{name:/A sending cell releases identical chemical signals/i});
    await expect(diagram).toBeVisible();
    await expect.poll(()=>diagram.evaluate(img=>img.complete && img.naturalWidth>0)).toBe(true);
    const box = await diagram.boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x+box.width).toBeLessThanOrEqual(width+1);
    expect(box.width / box.height).toBeCloseTo(360/260,1);
    await expect(page.locator('.hero-diagram figcaption')).toContainText('not to scale');
  }
});

test('editorial approval is disclosed as AI-assisted and linked to its review record', async ({page}) => {
  await page.goto('./');
  await expect(page.locator('footer')).toContainText('AI-assisted scientific editorial review');
  await expect(page.locator('footer')).toContainText('No qualified human scientific or medical approval');
  await page.goto(route(lessons[0]));
  const evidence = page.locator('#evidence');
  await expect(evidence).toContainText('AI-assisted scientific editorial review completed on');
  await expect(evidence).toContainText('not qualified human scientific or medical approval');
  await expect(evidence.getByRole('link',{name:'View the chapter review record'})).toHaveAttribute('href',/content\/reviews\/chemical-communication\.json$/);
});
