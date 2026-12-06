import {expect, test} from '@playwright/test';

test('explicit offline save, cold lesson load, failed retry, and scoped removal', async ({page, context}) => {
  await page.goto('./');
  await page.locator('#offline > summary').click();
  await expect(page.locator('#offline-save')).toBeEnabled();
  await expect(page.locator('#offline-status')).toContainText('not saved');
  const lessonPath = await page.evaluate(async () => {
    const response = await fetch('offline-manifest.json');
    const manifest = await response.json();
    const lesson = manifest.files.find(file => file.path === 'lessons/how-a-signal-reaches-a-cell/index.html');
    // An unrelated same-origin cache must survive any course cleanup.
    await caches.open('another-course-fixture');
    return lesson.path.replace(/index\.html$/, '');
  });
  expect(await page.evaluate(async () => (await caches.keys()).filter(name => name.startsWith('human-biochemistry-lab:')))).toEqual([]);

  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-status')).toContainText('Downloaded and ready to use offline', {timeout: 30000});
  await context.setOffline(true);
  const cold = await context.newPage();
  await cold.goto(lessonPath.slice(0, -1));
  expect(cold.url()).toMatch(new RegExp(lessonPath + '$'));
  await expect(cold.locator('main')).toBeVisible();
  await expect(cold.locator('[data-receptor-lab]')).toBeVisible();
  await cold.goto('chapters/biological-regulation/');
  await expect(cold.locator('main')).toContainText(/available/i);
  await cold.goto('lessons/homeostasis/');
  await expect(cold.locator('[data-feedback-lab]')).toBeVisible();
  await cold.goto('lessons/what-a-biomarker-measures/');
  await expect(cold.locator('main')).toContainText(/planned/i);
  await expect(cold.locator('#mark-read')).toHaveCount(0);
  await cold.locator('#offline > summary').click();
  await expect(cold.locator('#offline-status')).toContainText('Downloaded and ready to use offline');
  await expect(cold.locator('#offline-check')).toBeEnabled();

  // A connection failure during another explicit download must not destroy the
  // previously verified copy; learners can retry on reconnection.
  await cold.locator('#offline-save').click();
  await expect(cold.locator('#offline-status')).toContainText('Retry using the offline controls', {timeout: 30000});
  await expect(cold.locator('#offline-status')).toContainText('Downloaded and ready to use offline');
  await context.setOffline(false);
  cold.once('dialog', dialog => dialog.accept());
  await cold.locator('#offline-remove').click();
  await expect(cold.locator('#offline-status')).toContainText('Offline course files removed');
  expect(await cold.evaluate(() => caches.keys())).toEqual(['another-course-fixture']);
});

import {createServer} from 'node:http';
import {cp, mkdtemp, readFile, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {extname, join, resolve, sep} from 'node:path';
import {createOfflineManifest} from '../../scripts/offline-manifest.mjs';

test('a damaged update keeps the previous release; verified update needs explicit reload', async ({page}) => {
  const fixture = await mkdtemp(join(tmpdir(), 'biochem-release-browser-'));
  await cp(resolve('dist'), fixture, {recursive: true});
  const contentTypes = {
    '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
    '.json': 'application/json', '.svg': 'image/svg+xml'
  };
  const prefix = '/fixture-course/';
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (!url.pathname.startsWith(prefix)) throw new Error('Missing');
      let file = resolve(fixture, decodeURIComponent(url.pathname.slice(prefix.length)));
      if (!(file === fixture || file.startsWith(fixture + sep))) throw new Error('Missing');
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      response.writeHead(200, {'Content-Type': contentTypes[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
      response.end(await readFile(file));
    } catch {
      if (!response.headersSent) response.writeHead(404);
      response.end();
    }
  });
  await new Promise(resolveListening => server.listen(0, '127.0.0.1', resolveListening));
  try {
    await page.goto(`http://127.0.0.1:${server.address().port}${prefix}`);
    const oldVersion = await page.locator('meta[name="course-version"]').getAttribute('content');
    await page.locator('#offline > summary').click();
    await expect(page.locator('#offline-save')).toBeEnabled();
    await page.locator('#offline-save').click();
    await expect(page.locator('#offline-status')).toContainText(`(release ${oldVersion.slice(0, 8)})`);

    const overview = join(fixture, 'index.html');
    const html = await readFile(overview, 'utf8');
    await writeFile(overview, html.replace('</main>', '<p id="update-fixture-marker">Updated release fixture</p></main>'));
    const updated = await createOfflineManifest(fixture);
    expect(updated.version).not.toEqual(oldVersion);
    const css = join(fixture, 'assets', 'site.css');
    const validCSS = await readFile(css);
    await writeFile(css, '/* damaged file */');
    await page.locator('#offline-check').click();
    await expect(page.locator('#offline-save')).toHaveText('Update offline copy');
    await page.locator('#offline-save').click();
    await expect(page.locator('#offline-status')).toContainText('Could not verify course file');
    await expect(page.locator('#offline-status')).toContainText(`(release ${oldVersion.slice(0, 8)})`);
    await expect(page.locator('#offline-reload')).toBeHidden();

    await writeFile(css, validCSS);
    await page.locator('#offline-save').click();
    await expect(page.locator('#offline-status')).toContainText(`(release ${updated.version.slice(0, 8)})`);
    await expect(page.locator('#offline-reload')).toBeVisible();
    // Merely downloading the new release must not replace an open document.
    await expect(page.locator('meta[name="course-version"]')).toHaveAttribute('content', oldVersion);
    await expect(page.locator('#update-fixture-marker')).toHaveCount(0);
    await page.locator('#offline-reload').click();
    await expect(page.locator('meta[name="course-version"]')).toHaveAttribute('content', updated.version);
    await expect(page.locator('#update-fixture-marker')).toBeVisible();
  } finally {
    await new Promise(resolveClosed => server.close(resolveClosed));
    await rm(fixture, {recursive: true, force: true});
  }
});
