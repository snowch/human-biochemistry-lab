import {expect, test} from '@playwright/test';

test('offline first-download retry, quiet saved state, cold lessons, repair and scoped removal', async ({page, context}) => {
  test.setTimeout(60000);
  await page.goto('./');
  await page.locator('#offline > summary').click();
  await expect(page.locator('#offline-save')).toBeEnabled();
  await expect(page.locator('#offline-status')).toHaveText('Course not saved for offline use.');
  await expect(page.locator('#offline-check')).toBeHidden();
  await expect(page.locator('#offline-remove')).toBeHidden();
  const lessonPath = await page.evaluate(async () => {
    const response = await fetch('offline-manifest.json');
    const manifest = await response.json();
    const lesson = manifest.files.find(file => file.path === 'lessons/how-a-signal-reaches-a-cell/index.html');
    // An unrelated same-origin cache must survive any course cleanup.
    await caches.open('another-course-fixture');
    return lesson.path.replace(/index\.html$/, '');
  });
  expect(await page.evaluate(async () => (await caches.keys()).filter(name => name.startsWith('human-biochemistry-lab:')))).toEqual([]);

  await context.setOffline(true);
  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-status')).toContainText('Reconnect to the internet and retry');
  await expect(page.locator('#offline-save')).toHaveText('Retry download');
  await expect(page.locator('#offline-check')).toBeHidden();
  await context.setOffline(false);
  await page.locator('#offline-save').click();
  await expect(page.locator('#offline-status')).toContainText('Saved for offline use', {timeout: 30000});
  await expect(page.locator('#offline-save')).toBeHidden();
  await expect(page.locator('#offline-check')).toBeVisible();
  await expect(page.locator('#offline-remove')).toBeVisible();

  await context.setOffline(true);
  const cold = await context.newPage();
  await cold.goto(lessonPath.slice(0, -1));
  expect(cold.url()).toMatch(new RegExp(lessonPath + '$'));
  await expect(cold.locator('main')).toBeVisible();
  await expect(cold.locator('[data-worked-case]').first()).toBeVisible();
  await cold.goto('lessons/receptors-and-target-cells/');
  await cold.locator('details.optional-exploration > summary').click();
  await expect(cold.locator('[data-receptor-lab]')).toBeVisible();
  await cold.goto('chapters/biological-regulation/');
  await expect(cold.locator('main')).toContainText(/available/i);
  await cold.goto('lessons/homeostasis/');
  await expect(cold.locator('[data-worked-case]').first()).toBeVisible();
  await cold.locator('#mark-read').check();
  await cold.goto('lessons/adaptation-and-recovery/');
  await cold.locator('details.optional-exploration > summary').click();
  await expect(cold.locator('[data-feedback-lab]')).toBeVisible();
  await cold.goto('lessons/what-a-biomarker-measures/');
  await expect(cold.locator('main')).toContainText(/planned/i);
  await expect(cold.locator('#mark-read')).toHaveCount(0);
  await cold.locator('#offline > summary').click();
  await expect(cold.locator('#offline-status')).toContainText('Saved for offline use');
  await expect(cold.locator('#offline-save')).toBeHidden();
  await expect(cold.locator('#offline-check')).toBeEnabled();

  // Checking for an online update while disconnected must not invalidate the
  // verified copy or offer a misleading routine re-download.
  await cold.locator('#offline-check').click();
  await expect(cold.locator('#offline-status')).toContainText('Could not check for updates');
  await expect(cold.locator('#offline-status')).toContainText('Saved for offline use');
  await expect(cold.locator('#offline-save')).toBeHidden();

  await context.setOffline(false);
  // Eviction/damage is detected by the next explicit integrity check, and
  // repair restores the full verified release.
  await cold.evaluate(async () => {
    const key=(await caches.keys()).find(name=>name.startsWith('human-biochemistry-lab:') && name.includes(':release-'));
    const cache=await caches.open(key);
    const asset=(await cache.keys()).find(request=>request.url.endsWith('/chapters/biological-regulation/index.html'));
    if (!asset || !await cache.delete(asset)) throw new Error('Fixture could not evict the release file');
  });
  await cold.locator('#offline-check').click();
  await expect(cold.locator('#offline-status')).toContainText('incomplete or damaged');
  await expect(cold.locator('#offline-save')).toHaveText('Repair offline copy');
  await cold.locator('#offline-save').click();
  await expect(cold.locator('#offline-status')).toContainText('Saved for offline use', {timeout: 30000});

  await context.setOffline(true);
  await cold.locator('#offline-check').click();
  await expect(cold.locator('#offline-status')).toContainText('Could not check for updates');
  await context.setOffline(false);
  cold.once('dialog', dialog => dialog.accept());
  await cold.locator('#offline-remove').click();
  await expect(cold.locator('#offline-status')).toContainText('Offline course files removed');
  await expect(cold.locator('#offline-status')).not.toContainText('Could not check');
  await expect(cold.locator('#offline-status')).not.toContainText('Saved for offline use');
  await expect(cold.locator('#offline-save')).toHaveText('Save offline copy');
  await expect(cold.locator('#offline-check')).toBeHidden();
  expect(await cold.evaluate(() => caches.keys())).toEqual(['another-course-fixture']);
  expect(await cold.evaluate(()=>JSON.parse(localStorage.getItem('human-biochemistry-lab:reading:v1')).read)).toContain('homeostasis');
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
    await expect(page.locator('#offline-save')).toBeHidden();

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
    await expect(page.locator('#offline-status')).toContainText('A downloaded course file could not be verified');
    await expect(page.locator('#offline-status')).toContainText(`(release ${oldVersion.slice(0, 8)})`);
    await expect(page.locator('#offline-save')).toHaveText('Retry update');
    await expect(page.locator('#offline-reload')).toBeHidden();

    await writeFile(css, validCSS);
    await page.locator('#offline-save').click();
    await expect(page.locator('#offline-status')).toContainText(`(release ${updated.version.slice(0, 8)})`);
    await expect(page.locator('#offline-reload')).toBeVisible();
    await expect(page.locator('#offline-save')).toBeHidden();
    await expect(page.locator('#offline-check')).toBeHidden();
    await expect(page.locator('#offline-remove')).toBeHidden();
    // Merely downloading the new release must not replace an open document.
    await expect(page.locator('meta[name="course-version"]')).toHaveAttribute('content', oldVersion);
    await expect(page.locator('#update-fixture-marker')).toHaveCount(0);
    await page.locator('#offline-reload').click();
    await expect(page.locator('meta[name="course-version"]')).toHaveAttribute('content', updated.version);
    await expect(page.locator('#update-fixture-marker')).toBeVisible();
    if (!(await page.locator('#offline').evaluate(element=>element.open))) {
      await page.locator('#offline > summary').click();
    }
    await expect(page.locator('#offline-status')).toContainText('Saved for offline use');
    await expect(page.locator('#offline-reload')).toBeHidden();
    await expect(page.locator('#offline-save')).toBeHidden();
  } finally {
    await new Promise(resolveClosed => server.close(resolveClosed));
    await rm(fixture, {recursive: true, force: true});
  }
});
