import {test, expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {readFileSync} from 'node:fs';

const chapters = Array.from({length:15},(_,i)=>JSON.parse(readFileSync(new URL('../../content/chapter-'+(i+1)+'.json',import.meta.url),'utf8')));
const available = chapters.filter(c=>c.status==='published').flatMap(c=>c.lessons);
const planned = chapters.filter(c=>c.status==='planned').flatMap(c=>c.lessons);
const chapterPath = c => 'chapters/'+c.id+'/';
const lessonPath = l => 'lessons/'+l.id+'/';

test('all curriculum chapter and lesson routes exist under the Pages subpath', async ({request}) => {
  expect(chapters).toHaveLength(15);
  expect(planned).toHaveLength(52);
  const paths = [...chapters.map(chapterPath), ...chapters.flatMap(c=>c.lessons.map(lessonPath))];
  expect(new Set(paths).size).toBe(75);
  for (let i=0;i<paths.length;i+=12) {
    const batch = paths.slice(i,i+12);
    const responses = await Promise.all(batch.map(path=>request.get(path)));
    for (const [j, response] of responses.entries()) expect(response.status(),batch[j]).toBe(200);
  }
  const manifest = await (await request.get('offline-manifest.json')).json();
  const files = new Set(manifest.files.map(file=>file.path));
  for (const path of paths) expect(files.has(path+'index.html'),path).toBeTruthy();
});

test('overview exposes all 15 chapters and 60 lesson titles with a truthful available count', async ({page}) => {
  await page.goto('./');
  await expect(page.locator('.chapter-card')).toHaveCount(15);
  await expect(page.locator('[data-search-item]')).toHaveCount(60);
  await expect(page.locator('[data-search-item][data-status="published"]')).toHaveCount(8);
  await expect(page.locator('[data-search-item][data-status="planned"]')).toHaveCount(52);
  await expect(page.locator('#progress-label')).toContainText('0 of 8');
  // Find a future topic using the same search as currently available lessons.
  const target = chapters[14].lessons[3];
  await page.getByLabel('Search lessons').fill(target.title);
  const result = page.locator('[data-search-item]').filter({hasText:target.title});
  await expect(result).toBeVisible();
  await expect(result).toHaveAttribute('data-status','planned');
  await expect(page.locator('.chapter-card').filter({has:result}).locator('.status-badge')).toHaveText('Planned');
  await result.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(target.id+'/$'));
  await expect(page.locator('main').getByRole('heading',{name:target.title,level:1,exact:true})).toBeVisible();
  await expect(page.locator('main')).toContainText(/planned/i);
  await expect(page.locator('main')).toContainText(/not yet (available|published)|coming soon|no lesson content/i);
});

test('planned outlines and lessons are real pages, not published lessons, and preserve resume', async ({page}) => {
  await page.goto(lessonPath(available[1]));
  await page.getByLabel('Mark this lesson as read').check();
  await page.getByLabel('Mark this lesson as read').uncheck();
  await page.goto(chapterPath(chapters[2]));
  await expect(page.locator('main').getByRole('heading',{name:chapters[2].title,level:1,exact:true})).toBeVisible();
  for (const lesson of chapters[2].lessons) {
    await expect(page.locator('main').getByRole('link',{name:new RegExp(lesson.title,'i')})).toBeVisible();
  }
  await page.locator('main').getByRole('link',{name:new RegExp(chapters[2].lessons[0].title,'i')}).click();
  await expect(page.locator('main').getByRole('heading',{name:chapters[2].lessons[0].title,level:1,exact:true})).toBeVisible();
  for (const selector of ['#mark-read','#lesson-notes','#prediction','#investigation','#check','#evidence','[data-receptor-lab]','[data-feedback-lab]']) await expect(page.locator(selector)).toHaveCount(0);
  expect(await page.locator('body').getAttribute('data-current-lesson')).toBeNull();
  expect(await page.evaluate(()=>document.body.dataset.lessonIds.split(' '))).toEqual(available.map(l=>l.id));
  await page.goto('./');
  await expect(page.locator('#progress-label')).toContainText('0 of 8');
  await page.locator('[data-start-resume]').click();
  await expect(page).toHaveURL(new RegExp(available[1].id+'/$'));
});

test('planned chapter and lesson pages remain navigable with JS disabled', async ({browser}) => {
  const ctx=await browser.newContext({javaScriptEnabled:false});
  try {
    const page=await ctx.newPage();
    const target=chapters[2];
    await page.goto('http://127.0.0.1:4173/human-biochemistry-lab/'+chapterPath(target));
    const link=page.locator('main').getByRole('link',{name:new RegExp(target.lessons[0].title,'i')});
    await expect(link).toBeVisible();
    await link.click();
    await expect(page.locator('main').getByRole('heading',{name:target.lessons[0].title,level:1,exact:true})).toBeVisible();
    await expect(page.locator('main')).toContainText(/planned/i);
  } finally { await ctx.close(); }
});

for (const width of [360,800,1440]) {
  test('planned chapter and lesson accessibility at '+width+'px', async ({page}) => {
    await page.setViewportSize({width,height:900});
    for (const path of [chapterPath(chapters[2]),lessonPath(chapters[2].lessons[0])]) {
      await page.goto(path);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
      const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(results.violations, JSON.stringify(results.violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})),null,2)).toEqual([]);
    }
  });
}
