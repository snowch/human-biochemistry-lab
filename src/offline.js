// Offline access is opt-in. Registering the worker does not save course content.
const $ = id => document.getElementById(id);
const base = new URL('../', import.meta.url);
const version = document.querySelector('meta[name="course-version"]')?.content;
const supported = window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window;
const controls = [$('offline-save'), $('offline-check'), $('offline-remove')];
let registration;
let snapshot = {savedVersion: null, ready: false, hasFiles: false};
let latest = null;
let checking = '';
let busy = false;
let connected = false;
let verificationFailed = false;

function short(id) { return id ? id.slice(0, 8) : 'unknown'; }
function status(text) { $('offline-status').textContent = text; }
function progress(done, total) {
  const bar = $('offline-progress');
  bar.hidden = false;
  bar.setAttribute('aria-label', 'Course file download progress');
  bar.max = total;
  bar.value = done;
  status(`Downloading and verifying course files: ${done} of ${total}.`);
}

function render(message = '') {
  const {savedVersion, ready, hasFiles} = snapshot;
  const different = latest && latest !== (savedVersion || version);
  const needsReload = ready && savedVersion !== version;
  $('offline-save').textContent = savedVersion
    ? !ready ? 'Repair offline copy' : different ? 'Update offline copy' : 'Save offline copy again'
    : 'Save offline copy';
  $('offline-badge').textContent = busy ? '— working' : verificationFailed ? '— could not verify' :
    ready ? '— ready' : savedVersion ? '— needs repair' : '— not saved';
  for (const control of controls) control.disabled = busy || !connected;
  $('offline-remove').disabled = busy || !connected || (!hasFiles && !verificationFailed);
  $('offline-reload').hidden = !needsReload;
  $('offline-reload').disabled = busy;
  $('offline-progress').hidden = !busy;
  const summary = ready
    ? `Downloaded and ready to use offline (release ${short(savedVersion)}).`
    : savedVersion
      ? 'The saved copy is incomplete or damaged. Reconnect and repair it.'
      : hasFiles
        ? 'Course not saved for offline use. A partial download remains; retry or remove it.'
        : 'Course not saved for offline use.';
  const reloadNote = needsReload ? ' Select Reload saved course to load the verified saved release.' : '';
  const latestNote = latest
    ? different
      ? ' An updated course release is available. Download it explicitly to replace the offline copy.'
      : ' Up to date with the online release.'
    : '';
  status((verificationFailed ? 'Could not verify the saved copy. Recheck or retry. ' : '') +
    summary + reloadNote + latestNote + (checking ? ' ' + checking : '') +
    (message ? ' ' + message : ''));
}

async function connectWorker() {
  registration = await navigator.serviceWorker.getRegistration(base.href);
  if (!registration) registration = await navigator.serviceWorker.register(new URL('sw.js', base), {scope: base.href});
  // The course may already be installed during an entirely offline cold launch.
  registration = registration.active ? registration : await navigator.serviceWorker.ready;
  connected = Boolean(registration.active);
  if (!connected) throw new Error('Offline worker could not start.');
}

function request(type, data = {}, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    const worker = registration?.active;
    if (!worker) return reject(new Error('Offline access is not connected. Reload the course online.'));
    const channel = new MessageChannel();
    let timeout;
    const finish = (callback, value) => {
      clearTimeout(timeout);
      channel.port1.close();
      callback(value);
    };
    function renew() {
      clearTimeout(timeout);
      timeout = setTimeout(() => finish(reject, new Error('Offline task timed out. Check status before retrying.')), 45000);
    }
    renew();
    channel.port1.onmessage = ({data: response}) => {
      if (response.type === 'progress') { renew(); onProgress(response.done, response.total); }
      else if (response.type === 'result') finish(resolve, response.result);
      else if (response.type === 'error') finish(reject, new Error(response.message));
    };
    try { worker.postMessage({type, ...data}, [channel.port2]); }
    catch (error) { finish(reject, error); }
  });
}

async function refreshStatus() {
  try {
    snapshot = await request('STATUS');
    verificationFailed = false;
  } catch {
    verificationFailed = true;
  }
}

async function checkLatest() {
  try {
    const response = await fetch(new URL('offline-manifest.json', base), {
      cache: 'no-store',
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error('Unavailable');
    const manifest = await response.json();
    if (!/^[a-f0-9]{64}$/.test(manifest.version)) throw new Error('Invalid manifest');
    latest = manifest.version;
    checking = '';
  } catch {
    latest = null;
    checking = 'Could not check the online release. Your saved copy is not changed.';
  }
}

async function perform(task, label) {
  if (busy || !connected) return;
  busy = true;
  render();
  // Keep the native progress element hidden until a real transfer reports a total.
  $('offline-progress').hidden = true;
  status(label);
  let message;
  try {
    message = await task();
  } catch (error) {
    await refreshStatus();
    message = `${error.message.replace(/[.?!]?$/, '.')} Retry using the offline controls when connected.`;
  } finally {
    busy = false;
    render(message);
  }
}

if (!supported) {
  $('offline-badge').textContent = '— unavailable';
  status('Offline saving is not supported in this browser or connection. You can still read the course online.');
} else if ($('offline')) {
  $('offline-check').addEventListener('click', () => perform(async () => {
    await refreshStatus();
    await checkLatest();
  }, 'Checking the saved course and online version…'));

  $('offline-save').addEventListener('click', () => perform(async () => {
    snapshot = await request('SAVE', {version: latest}, progress);
    verificationFailed = false;
    latest = snapshot.savedVersion;
    checking = '';
    return 'Offline download verified. You can disconnect now.';
  }, 'Preparing the offline download…'));

  $('offline-remove').addEventListener('click', () => {
    if (!window.confirm('Remove this course’s offline files? Reading progress and other courses will not be removed.')) return;
    perform(async () => {
      snapshot = await request('REMOVE');
      verificationFailed = false;
      return 'Offline course files removed. Reading progress was not changed.';
    }, 'Removing course offline files…');
  });

  $('offline-reload').addEventListener('click', () => location.reload());

  async function initialize() {
    status('Checking offline access…');
    try {
      await connectWorker();
      busy = true;
      await refreshStatus();
      // A small manifest check is not an opt-in or course download.
      if (navigator.onLine) await checkLatest();
      else checking = 'Reconnect to check the online release.';
      busy = false;
      render();
    } catch {
      busy = false;
      connected = false;
      $('offline-badge').textContent = '— unavailable';
      status('Could not start offline access. Reload this page when connected to retry.');
    }
  }
  initialize();
  // Recheck only on returning to an existing tab, not by periodically downloading.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && connected && !busy) {
      perform(async () => { await refreshStatus(); }, 'Checking the saved copy…');
    }
  });
}
