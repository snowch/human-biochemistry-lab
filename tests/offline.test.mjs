import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createOfflineManifest} from '../scripts/offline-manifest.mjs';

test('offline manifest fingerprints the complete build deterministically with exact file hashes', async () => {
  const dist = await mkdtemp(join(tmpdir(), 'biochem-offline-'));
  try {
    await mkdir(join(dist, 'assets'));
    await mkdir(join(dist, 'lessons', 'first'), {recursive: true});
    const template = '<meta name="course-version" content="{{OFFLINE_VERSION}}"><h1>First</h1>';
    await writeFile(join(dist, 'index.html'), template);
    await writeFile(join(dist, 'lessons', 'first', 'index.html'), template);
    await writeFile(join(dist, 'assets', 'offline.js'), 'console.log("ready")');
    await writeFile(join(dist, '.nojekyll'), '');
    const manifest = await createOfflineManifest(dist);
    assert.match(manifest.version, /^[a-f0-9]{64}$/);
    assert.deepEqual(manifest.files.map(file => file.path), [
      'assets/offline.js', 'index.html', 'lessons/first/index.html', 'sw.js'
    ]);
    for (const file of manifest.files) {
      const bytes = await readFile(join(dist, file.path));
      assert.equal(bytes.byteLength, file.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
    }
    assert.match(await readFile(join(dist, 'index.html'), 'utf8'), new RegExp(manifest.version));
    assert.deepEqual(await createOfflineManifest(dist), manifest);
    await writeFile(join(dist, 'assets', 'offline.js'), 'console.log("new release")');
    const updated = await createOfflineManifest(dist);
    assert.notEqual(updated.version, manifest.version);
    assert.match(await readFile(join(dist, 'lessons', 'first', 'index.html'), 'utf8'), new RegExp(updated.version));
  } finally {
    await rm(dist, {recursive: true, force: true});
  }
});
