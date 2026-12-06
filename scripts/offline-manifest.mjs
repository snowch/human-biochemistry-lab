// Generate a deterministic release ID and an integrity manifest from the finished build.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const manifestPath = 'offline-manifest.json';
const marker = '{{OFFLINE_VERSION}}';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function list(directory, prefix = '') {
  const paths = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) paths.push(...await list(resolve(directory, entry.name), name + '/'));
    else if (entry.isFile() && name !== manifestPath && name !== '.nojekyll') paths.push(name);
  }
  return paths.sort();
}

export async function createOfflineManifest(dist) {
  await writeFile(resolve(dist, 'sw.js'), await readFile(new URL('../src/sw.js', import.meta.url)));
  const paths = await list(dist);
  if (!paths.includes('index.html') || !paths.includes('assets/offline.js')) {
    throw new Error('Offline manifest requires the course overview and offline controls.');
  }
  const sourceFiles = await Promise.all(paths.map(async path => {
    const bytes = await readFile(resolve(dist, path));
    return { path, bytes };
  }));
  const version = sha256(JSON.stringify(sourceFiles.map(({path, bytes}) => {
    // Permit re-running manifest generation over an already fingerprinted build.
    const data = path.endsWith('.html')
      ? bytes.toString('utf8').replace(/(<meta name="course-version" content=")[a-f0-9]{64}(">)/g, '$1' + marker + '$2')
      : bytes;
    return [path, sha256(data)];
  })));
  const files = [];
  for (const {path, bytes: raw} of sourceFiles) {
    const bytes = path.endsWith('.html')
      ? Buffer.from(raw.toString('utf8')
        .replace(/(<meta name="course-version" content=")[a-f0-9]{64}(">)/g, '$1' + marker + '$2')
        .replaceAll(marker, version), 'utf8')
      : raw;
    if (path.endsWith('.html')) await writeFile(resolve(dist, path), bytes);
    files.push({path, bytes: bytes.byteLength, sha256: sha256(bytes)});
  }
  const manifest = {version, files};
  await writeFile(resolve(dist, manifestPath), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}
