/* Course-only offline release manager. Installation downloads no lessons. */
const BASE = new URL(self.registration.scope);
// Same-origin GitHub Pages can host several independent courses.
const PREFIX = 'human-biochemistry-lab:' + encodeURIComponent(BASE.pathname) + ':';
const META = PREFIX + 'state';
const POINTER = new URL('__course_offline_pointer__', BASE).href;
const MANIFEST = new URL('offline-manifest.json', BASE).href;
const STORED_MANIFEST = new URL('__course_saved_manifest__', BASE).href;
let operation = false;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function withinCourse(url) {
  return url.origin === BASE.origin && url.pathname.startsWith(BASE.pathname);
}

function validateManifest(value) {
  if (!value || !/^[a-f0-9]{64}$/.test(value.version) ||
    !Array.isArray(value.files) || !value.files.length) {
    throw new Error('Invalid course manifest. Try checking for updates again.');
  }
  const paths = new Set();
  for (const file of value.files) {
    if (!file || typeof file.path !== 'string' ||
      !/^[a-zA-Z0-9_./-]+$/.test(file.path) ||
      file.path.split('/').some(part => !part || part === '..' || part === '.') ||
      !withinCourse(new URL(file.path, BASE)) ||
      !Number.isSafeInteger(file.bytes) || file.bytes < 0 ||
      !/^[a-f0-9]{64}$/.test(file.sha256) || paths.has(file.path) ||
      ['offline-manifest.json', '__course_offline_pointer__', '__course_saved_manifest__'].includes(file.path)) {
      throw new Error('Invalid offline file list.');
    }
    paths.add(file.path);
  }
  if (!paths.has('index.html') || !paths.has('assets/offline.js')) {
    throw new Error('Incomplete course manifest.');
  }
  return value;
}

async function readPointer() {
  const response = await caches.match(POINTER, {cacheName: META});
  if (!response) return null;
  const value = await response.json();
  if (!value || typeof value.cache !== 'string' || !value.cache.startsWith(PREFIX + 'release-')) return null;
  return value;
}

async function releaseManifest(cacheName) {
  const response = await caches.match(STORED_MANIFEST, {cacheName});
  return response ? validateManifest(await response.json()) : null;
}

async function verified(response, file) {
  if (!response?.ok) return false;
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== file.bytes) return false;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  return hex === file.sha256;
}

async function status() {
  const pointer = await readPointer();
  if (!pointer) {
    const hasFiles = (await caches.keys()).some(name => name.startsWith(PREFIX));
    return {savedVersion: null, ready: false, hasFiles};
  }
  try {
    const manifest = await releaseManifest(pointer.cache);
    if (manifest && manifest.version === pointer.version) {
      for (const file of manifest.files) {
        const cached = await caches.match(new URL(file.path, BASE).href, {cacheName: pointer.cache});
        if (!await verified(cached, file)) return {savedVersion: pointer.version, ready: false, hasFiles: true};
      }
      return {savedVersion: pointer.version, ready: true, hasFiles: true};
    }
  } catch {
    // Interrupted or evicted/damaged storage is reported as repair, not success.
  }
  return {savedVersion: pointer.version, ready: false, hasFiles: true};
}

async function save(expectedVersion, progress) {
  const old = await readPointer();
  const response = await fetch(MANIFEST, {cache: 'no-store', redirect: 'error'});
  if (!response.ok) throw new Error('Could not download the course manifest.');
  const manifest = validateManifest(await response.json());
  if (expectedVersion && manifest.version !== expectedVersion) {
    throw new Error('The course changed while preparing the download. Check for updates and retry.');
  }
  // Never overwrite the currently verified release, even when repairing it.
  const stage = PREFIX + 'release-' + manifest.version + '-' + crypto.randomUUID();
  const cache = await caches.open(stage);
  let published = false;
  try {
    let done = 0;
    progress(done, manifest.files.length);
    for (const file of manifest.files) {
      const url = new URL(file.path, BASE).href;
      const downloaded = await fetch(url, {cache: 'no-store', redirect: 'error'});
      if (!await verified(downloaded.clone(), file)) {
        throw new Error('Could not verify course file: ' + file.path);
      }
      await cache.put(url, downloaded);
      progress(++done, manifest.files.length);
    }
    // Check the completed stage by reading the cache itself, not just responses.
    for (const file of manifest.files) {
      if (!await verified(await cache.match(new URL(file.path, BASE).href), file)) {
        throw new Error('The browser could not retain every file. Free storage and retry.');
      }
    }
    await cache.put(STORED_MANIFEST, new Response(JSON.stringify(manifest)));
    const state = {cache: stage, version: manifest.version};
    await (await caches.open(META)).put(POINTER, new Response(JSON.stringify(state)));
    published = true;
    // Keep one previous release for in-flight requests, but prune only this app.
    try {
      for (const name of await caches.keys()) {
        if (name.startsWith(PREFIX + 'release-') && name !== stage && name !== old?.cache) {
          await caches.delete(name);
        }
      }
    } catch {
      // Cleanup failure cannot invalidate the newly verified active release.
    }
    return {savedVersion: manifest.version, ready: true, hasFiles: true};
  } finally {
    if (!published) await caches.delete(stage).catch(() => {});
  }
}

async function remove() {
  // Erase the pointer first so new fetches use the network.
  await caches.delete(META);
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX + 'release-')) await caches.delete(name);
  }
  return {savedVersion: null, ready: false, hasFiles: false};
}

self.addEventListener('message', event => {
  const port = event.ports[0];
  if (!port || !event.source?.url || !withinCourse(new URL(event.source.url))) return;
  const {type, version} = event.data || {};
  event.waitUntil((async () => {
    const mutating = type === 'SAVE' || type === 'REMOVE';
    if (mutating && operation) {
      port.postMessage({type: 'error', message: 'Another offline task is running. Try again when it finishes.'});
      return;
    }
    if (mutating) operation = true;
    try {
      let result;
      if (type === 'STATUS') result = await status();
      else if (type === 'SAVE') result = await save(version, (done, total) => port.postMessage({type: 'progress', done, total}));
      else if (type === 'REMOVE') result = await remove();
      else throw new Error('Unknown offline operation.');
      port.postMessage({type: 'result', result});
    } catch (error) {
      port.postMessage({type: 'error', message: error instanceof Error ? error.message : 'Offline task failed.'});
    } finally {
      if (mutating) operation = false;
      port.close();
    }
  })());
});

async function fromSavedCourse(request) {
  let pointer;
  try { pointer = await readPointer(); } catch { return undefined; }
  if (!pointer) return undefined;
  const url = new URL(request.url);
  // The generated course has no query-driven data. Use canonical filenames
  // without retaining query strings in CacheStorage (including navigations).
  url.search = '';
  url.hash = '';
  if (url.pathname.endsWith('/')) url.pathname += 'index.html';
  const options = {cacheName: pointer.cache};
  const response = await caches.match(url.href, options);
  if (response || request.mode !== 'navigate' || url.pathname.endsWith('.html')) return response;
  // Mirror the static server's canonical redirect for slashless lessons.
  // Serving the HTML directly at a slashless URL would break its relative links.
  url.pathname += '/index.html';
  if (!await caches.match(url.href, options)) return undefined;
  const canonical = new URL(request.url);
  canonical.pathname += '/';
  return Response.redirect(canonical.href, 302);
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || !withinCourse(url) ||
    url.pathname === new URL('offline-manifest.json', BASE).pathname ||
    url.pathname === new URL('sw.js', BASE).pathname) return;
  // Saved content remains the selected release until the learner chooses to
  // update/remove. Unrecognised URLs are never opportunistically cached.
  event.respondWith((async () => {
    const cached = await fromSavedCourse(event.request).catch(() => undefined);
    return cached || fetch(event.request);
  })());
});
