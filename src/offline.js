// Offline access is opt-in. Registering the worker does not save course content.
const $ = id => document.getElementById(id);
const base = new URL('../', import.meta.url);
const version = document.querySelector('meta[name="course-version"]')?.content;
const supported = window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window;
const controls = [$('offline-save'), $('offline-check'), $('offline-remove')];
let registration;
let snapshot = {savedVersion: null, ready: false, hasFiles: false};
let latest = null;
let checkFailed = false;
let downloadProblem = null;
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
  const {savedVersion, hasFiles} = snapshot;
  const ready = snapshot.ready && !verificationFailed;
  const needsReload = ready && savedVersion !== version;
  const updateAvailable = ready && latest && latest !== savedVersion;
  const repair = !ready && (hasFiles || savedVersion || verificationFailed);
  const save = $('offline-save');
  const check = $('offline-check');
  const remove = $('offline-remove');
  const reload = $('offline-reload');

  // Ready is a quiet state, not another invitation to download the same copy.
  // An installed replacement gets one clear next step rather than competing
  // Save / Update / Remove buttons.
  save.hidden = needsReload || (ready && !updateAvailable && !downloadProblem);
  save.textContent = downloadProblem
    ? ready ? 'Retry update' : repair ? 'Retry repair' : 'Retry download'
    : ready ? 'Update offline copy' : repair ? 'Repair offline copy' : 'Save offline copy';
  check.hidden = needsReload || (!ready && !verificationFailed);
  check.textContent = verificationFailed ? 'Check saved copy' : 'Check for updates';
  remove.hidden = needsReload || (!hasFiles && !verificationFailed);
  reload.hidden = !needsReload;
  $('offline-badge').textContent = busy ? '— working' : needsReload ? '— update ready' :
    verificationFailed ? '— could not verify' : ready ? '— saved' : repair ? '— needs repair' :
      downloadProblem ? '— download failed' : '— not saved';
  for (const control of [...controls, reload]) control.disabled = busy || !connected;
  $('offline-progress').hidden = true;

  const summary = needsReload
    ? `Updated copy saved (release ${short(savedVersion)}). Reload to use it.`
    : verificationFailed
      ? 'Could not verify the offline copy. Check again or repair it while connected.'
      : ready
        ? `Saved for offline use (release ${short(savedVersion)}).`
        : repair
          ? 'Offline copy incomplete or damaged. Reconnect to repair it.'
          : 'Course not saved for offline use.';
  const updateNote = !needsReload && updateAvailable && !downloadProblem
    ? ' An update is available.' : '';
  const checkNote = !needsReload && checkFailed && ready && !downloadProblem
    ? ' Could not check for updates; reconnect and try again.' : '';
  const failureNote = !needsReload && downloadProblem
    ? ' ' + downloadProblem : '';
  status(summary + updateNote + checkNote + failureNote + (message ? ' ' + message : ''));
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
    const previous = snapshot;
    snapshot = await request('STATUS');
    verificationFailed = false;
    // Another tab may have installed or removed a copy. Don't carry an old
    // release's check/failure text into a different saved state.
    if (previous.savedVersion !== snapshot.savedVersion || (previous.hasFiles && !snapshot.hasFiles)) {
      latest = null;
      checkFailed = false;
      downloadProblem = null;
    }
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
    checkFailed = false;
    return true;
  } catch {
    latest = null;
    checkFailed = true;
    return false;
  }
}

function describeDownloadProblem(error) {
  const detail = String(error?.message || '');
  if (/course changed while preparing/i.test(detail)) {
    latest = null; // A retry must not demand the now obsolete manifest.
    return 'The online course changed during the download. Retry to save the current release.';
  }
  if (/could not verify course file/i.test(detail)) {
    return 'A downloaded course file could not be verified. Retry the download when connected.';
  }
  if (/invalid course manifest|incomplete course manifest|invalid offline file list/i.test(detail)) {
    return 'The course download information could not be verified. Reconnect and retry.';
  }
  if (/could not retain every file|quota|storage/i.test(detail)) {
    return 'The browser could not store all course files. Free space and retry.';
  }
  if (/timed out/i.test(detail)) {
    return 'Download timed out. Reconnect and retry.';
  }
  if (/failed to fetch|network|download the course manifest|connection/i.test(detail)) {
    return 'Download failed. Reconnect to the internet and retry.';
  }
  return 'Could not complete the download. Check your connection and browser storage, then retry.';
}

async function perform(task, label, action = '') {
  if (busy || !connected) return;
  const focused = document.activeElement;
  busy = true;
  render();
  status(label);
  let message = '';
  try {
    message = await task();
  } catch (error) {
    await refreshStatus();
    if (action === 'save') downloadProblem = describeDownloadProblem(error);
    else message = action === 'remove'
      ? 'Could not remove all offline files. Try Remove offline copy again.'
      : 'Could not check the saved copy. Try again.';
  } finally {
    busy = false;
    render(message);
    // If the just-used action is now hidden, keep keyboard focus on a
    // meaningful remaining action, without stealing focus elsewhere.
    if ([...controls, $('offline-reload')].includes(focused) && focused.hidden &&
      (document.activeElement === focused || document.activeElement === document.body)) {
      const next = [$('offline-reload'), $('offline-save'), $('offline-check'), $('offline-remove')]
        .find(control => !control.hidden && !control.disabled);
      next?.focus();
    }
  }
}

if (!supported) {
  $('offline-badge').textContent = '— unavailable';
  status('Offline saving is not supported in this browser or connection. You can still read the course online.');
  for (const control of controls) control.hidden = true;
} else if ($('offline')) {
  $('offline-check').addEventListener('click', () => perform(async () => {
    await refreshStatus();
    if (snapshot.ready && !verificationFailed && await checkLatest()) {
      if (latest === snapshot.savedVersion) {
        downloadProblem = null;
        return 'No update found.';
      }
    }
    return '';
  }, 'Checking the saved course and online version…', 'check'));

  $('offline-save').addEventListener('click', () => perform(async () => {
    snapshot = await request('SAVE', {version: latest}, progress);
    verificationFailed = false;
    latest = snapshot.savedVersion;
    checkFailed = false;
    downloadProblem = null;
    return '';
  }, 'Preparing the offline download…', 'save'));

  $('offline-remove').addEventListener('click', () => {
    if (!window.confirm('Remove this course’s offline files? Reading progress and other courses will not be removed.')) return;
    perform(async () => {
      snapshot = await request('REMOVE');
      verificationFailed = false;
      latest = null;
      checkFailed = false;
      downloadProblem = null;
      return 'Offline course files removed. Reading progress was not changed.';
    }, 'Removing course offline files…', 'remove');
  });

  $('offline-reload').addEventListener('click', () => location.reload());

  async function initialize() {
    status('Checking offline access…');
    try {
      await connectWorker();
      busy = true;
      await refreshStatus();
      // Unsaved means exactly that: no routine download or freshness claim.
      if (snapshot.ready && !verificationFailed && snapshot.savedVersion === version && navigator.onLine) await checkLatest();
      busy = false;
      render();
    } catch {
      busy = false;
      connected = false;
      $('offline-badge').textContent = '— unavailable';
      status('Could not start offline access. Reload this page when connected to retry.');
      for (const control of controls) control.hidden = true;
    }
  }
  initialize();
  // Recheck only on returning to an existing tab, not by periodically downloading.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && connected && !busy) {
      perform(async () => { await refreshStatus(); }, 'Checking the saved copy…', 'check');
    }
  });
}
