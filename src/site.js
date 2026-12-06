/* Local-only progressive enhancement. Reading IDs and per-tab learning choices only; no personal observations or notes are persisted. */
const progressKey = 'human-biochemistry-lab:reading:v1';
const themeKey = 'human-biochemistry-lab:theme:v1';
const lessonIds = (document.body.dataset.lessonIds || '').split(' ').filter(Boolean);
const knownIds = new Set(lessonIds);
const currentLesson = document.body.dataset.currentLesson;
const base = document.body.dataset.base || './';
const all = selector => [...document.querySelectorAll(selector)];
const get = id => document.getElementById(id);

// Retain syntactically valid IDs from newer course releases. Only the
// currently available IDs participate in this release's visible progress.
const validId = id => typeof id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
const emptyState = () => ({read: [], lastVisited: null});
let storageAvailable = true;
function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    if (key === progressKey) storageAvailable = false;
    return null;
  }
}
function writeStored(key, value) {
  // If reading storage was inaccessible earlier, don't overwrite an unseen
  // saved record just because a subsequent write happens to be possible.
  if (key === progressKey && !storageAvailable) return false;
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    if (key === progressKey) storageAvailable = false;
    return false;
  }
}
function readState(fallback = emptyState()) {
  if (!storageAvailable) return fallback;
  try {
    const raw = readStored(progressKey);
    if (!storageAvailable) return fallback;
    const saved = JSON.parse(raw);
    return {
      read: Array.isArray(saved?.read) ? [...new Set(saved.read.filter(validId))] : [],
      lastVisited: validId(saved?.lastVisited) ? saved.lastVisited : null,
    };
  } catch {
    return fallback;
  }
}
let state = readState();
function saveState() {
  writeStored(progressKey, JSON.stringify(state));
  renderProgress();
}
function renderProgress() {
  const read = new Set(state.read);
  const count = lessonIds.filter(id => read.has(id)).length;
  const label = get('progress-label');
  if (label) label.textContent = count + ' of ' + lessonIds.length + ' marked as read';
  if (get('reading-progress')) get('reading-progress').value = count;
  all('[data-read-indicator]').forEach(indicator => {
    indicator.hidden = !knownIds.has(indicator.dataset.readIndicator) || !read.has(indicator.dataset.readIndicator);
  });
  if (get('mark-read')) get('mark-read').checked = knownIds.has(currentLesson) && read.has(currentLesson);
  all('[data-start-resume]').forEach(link => {
    const firstUnread = lessonIds.find(id => !read.has(id));
    const lastUnread = knownIds.has(state.lastVisited) && !read.has(state.lastVisited) ? state.lastVisited : null;
    if (lastUnread || (count > 0 && firstUnread)) {
      link.href = base + 'lessons/' + (lastUnread || firstUnread) + '/';
      link.textContent = 'Resume learning →';
    } else {
      link.href = base + 'lessons/' + lessonIds[0] + '/';
      link.textContent = count === lessonIds.length ? 'Revisit the course →' : 'Start the course →';
    }
  });
  all('[data-progress-storage]').forEach(el => {
    el.textContent = storageAvailable ? '' : 'Browser storage is not available. Reading progress can be kept only on this page until you reload or leave. Export it from Reading tools before leaving if needed.';
  });
  if (!storageAvailable) {
    const tools = get('reading-tools') || get('export-progress')?.closest('details');
    if (tools) tools.open = true;
  }
}
function recordVisit() {
  // An older cached release cannot resume a newer lesson, but it must not
  // discard that lesson as the last visited one. Fall back to known IDs here.
  if (knownIds.has(currentLesson) && (!state.lastVisited || knownIds.has(state.lastVisited))) {
    state.lastVisited = currentLesson;
    saveState();
  } else {
    renderProgress();
  }
}
recordVisit();
get('mark-read')?.addEventListener('change', event => {
  if (!knownIds.has(currentLesson)) return;
  // Read the latest shared record before changing one known ID; another tab
  // or release may have added progress since this page was rendered.
  state = readState(state);
  const read = new Set(state.read);
  if (event.target.checked) read.add(currentLesson);
  else read.delete(currentLesson);
  state.read = [...read];
  if (!state.lastVisited || knownIds.has(state.lastVisited)) state.lastVisited = currentLesson;
  saveState();
});
get('export-progress')?.addEventListener('click', () => {
  state = readState(state);
  renderProgress();
  const payload = JSON.stringify({
    schema: 'human-biochemistry-lab:reading:v1',
    read: state.read,
    lastVisited: state.lastVisited,
  }, null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'human-biochemistry-lab-reading-progress.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
get('reset-progress')?.addEventListener('click', () => {
  if (!window.confirm('Clear all reading progress for Human Biochemistry Lab on this browser, including progress from other course versions?')) return;
  state = emptyState();
  saveState();
});
// A page restored from the browser's back/forward cache may predate a later
// read-state change. Refresh only saved progress, keeping unsaved page state
// when browser storage has failed.
window.addEventListener('pageshow', event => {
  if (!event.persisted) return;
  if (storageAvailable) {
    state = readState(state);
    recordVisit();
    applyTheme(readStored(themeKey));
  }
});
window.addEventListener('storage', event => {
  if (event.key === progressKey && storageAvailable) {
    state = readState(state);
    renderProgress();
  }
  if (event.key === themeKey) applyTheme(readStored(themeKey));
});

for (const scope of all('[data-search-scope]')) {
  const field = scope.querySelector('[data-search]');
  const items = [...scope.querySelectorAll('[data-search-item]')];
  const groups = [...scope.querySelectorAll('[data-search-group]')];
  const count = scope.querySelector('[data-search-count]');
  let beforeSearch = null;
  function filterLessons() {
    const words = field.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (words.length && beforeSearch === null) {
      beforeSearch = new Map(groups.filter(group => group.tagName === 'DETAILS').map(group => [group, group.open]));
    }
    let available = 0;
    let planned = 0;
    for (const item of items) {
      const searchText = item.dataset.searchText.toLocaleLowerCase();
      item.hidden = !words.every(word => searchText.includes(word));
      if (!item.hidden) {
        if (item.dataset.status === 'published') available++;
        if (item.dataset.status === 'planned') planned++;
      }
    }
    for (const group of groups) {
      const matches = group.querySelector('[data-search-item]:not([hidden])');
      group.hidden = !matches;
      if (group.tagName === 'DETAILS') {
        if (words.length && matches) group.open = true;
        else if (!words.length && beforeSearch?.has(group)) group.open = beforeSearch.get(group);
      }
    }
    if (!words.length) beforeSearch = null;
    const matched = available + planned;
    const status = available + ' available · ' + planned + ' planned';
    count.textContent = words.length
      ? (matched === 0 ? 'No matching lessons. Try another term.' : matched + ' of ' + items.length + ' matching lesson titles · ' + status)
      : items.length + ' lesson titles · ' + status;
  }
  field?.addEventListener('input', filterLessons);
  if (field && count) filterLessons();
}
const contents = get('contents-panel');
if (contents && matchMedia('(max-width: 850px)').matches) contents.open = false;

const validThemes = new Set(['light', 'dark', 'system']);
function applyTheme(value) {
  const theme = validThemes.has(value) ? value : 'system';
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  if (get('theme-select')) get('theme-select').value = theme;
}
applyTheme(readStored(themeKey));
get('theme-select')?.addEventListener('change', event => {
  const theme = event.target.value;
  applyTheme(theme);
  writeStored(themeKey, theme);
});

// Remember only non-personal choice indices per lesson in this tab. Include
// a signature of the current questions/options so a changed lesson cannot
// silently attach an old checked answer to new material.
const predictions = all('input[name="prediction"]');
const checkChoices = all('input[name="check"]');
const checkForm = get('check-form');
const predictionStatus = get('prediction-status');
const defaultPredictionStatus = predictionStatus?.textContent || '';
const choiceKey = knownIds.has(currentLesson) && checkForm ? 'human-biochemistry-lab:lesson-choices:v1:' + currentLesson : null;
function choiceSignature() {
  const inputText = inputs => inputs.map(input => [
    input.value, input.closest('label')?.textContent, input.dataset.feedback,
  ]);
  const prompt = id => [...(get(id)?.querySelectorAll(':scope > p') || [])].at(-1)?.textContent;
  const data = JSON.stringify([
    prompt('prediction'), prompt('check'),
    inputText(predictions), inputText(checkChoices), checkForm?.dataset.correctIndex,
  ]);
  // This identifies changed content, not a security boundary.
  let hash = 2166136261;
  for (let index = 0; index < data.length; index++) {
    hash = Math.imul(hash ^ data.charCodeAt(index), 16777619);
  }
  return (hash >>> 0).toString(16);
}
const signature = choiceKey ? choiceSignature() : null;
const validChoice = (value, inputs) => typeof value === 'string' && inputs.some(input => input.value === value) ? value : null;
const emptyChoices = () => ({prediction: null, answer: null, checked: null});
let choices = emptyChoices();
let sessionAvailable = true;
function readChoices() {
  if (!choiceKey || !sessionAvailable) return null;
  let raw;
  try {
    raw = sessionStorage.getItem(choiceKey);
  } catch {
    sessionAvailable = false;
    return null;
  }
  try {
    const saved = JSON.parse(raw);
    if (!saved || saved.signature !== signature) return emptyChoices();
    const prediction = validChoice(saved.prediction, predictions);
    const answer = validChoice(saved.answer, checkChoices);
    const checked = answer && saved.checked === answer ? answer : null;
    return {prediction, answer, checked};
  } catch {
    return emptyChoices();
  }
}
function persistChoices() {
  if (!choiceKey || !sessionAvailable) return;
  try {
    sessionStorage.setItem(choiceKey, JSON.stringify({signature, ...choices}));
  } catch {
    sessionAvailable = false;
  }
}
function showPrediction() {
  if (!predictionStatus) return;
  predictionStatus.textContent = choices.prediction !== null
    ? 'Prediction selected. Compare it with the evidence below; you can revise it any time.'
    : defaultPredictionStatus;
}
function showCheckFeedback({prompt = false} = {}) {
  const feedback = get('check-feedback');
  if (!feedback) return;
  const choice = checkChoices.find(input => input.value === choices.answer);
  if (choice && choices.checked === choices.answer) {
    const correct = choice.value === checkForm.dataset.correctIndex;
    feedback.dataset.status = correct ? 'correct' : 'incorrect';
    feedback.textContent = (correct ? 'Correct. ' : 'Not quite. ') + choice.dataset.feedback;
  } else if (choice) {
    feedback.dataset.status = 'prompt';
    feedback.textContent = 'Answer selected. Choose Check my answer to check this choice.';
  } else if (prompt) {
    feedback.dataset.status = 'prompt';
    feedback.textContent = 'Choose an answer first, then check it.';
  } else {
    delete feedback.dataset.status;
    feedback.textContent = '';
  }
}
function restoreChoices() {
  const saved = readChoices();
  if (!saved) return;
  choices = saved;
  for (const radio of predictions) radio.checked = radio.value === choices.prediction;
  for (const radio of checkChoices) radio.checked = radio.value === choices.answer;
  showPrediction();
  showCheckFeedback();
}
restoreChoices();
for (const radio of predictions) {
  radio.addEventListener('change', () => {
    choices.prediction = validChoice(radio.value, predictions);
    persistChoices();
    showPrediction();
  });
}
for (const radio of checkChoices) {
  radio.addEventListener('change', () => {
    choices.answer = validChoice(radio.value, checkChoices);
    // An earlier correct/incorrect result is no longer about this choice.
    choices.checked = null;
    persistChoices();
    showCheckFeedback();
  });
}
checkForm?.addEventListener('submit', event => {
  event.preventDefault();
  const choice = event.currentTarget.querySelector('input[name="check"]:checked');
  choices.answer = validChoice(choice?.value, checkChoices);
  choices.checked = choices.answer;
  persistChoices();
  showCheckFeedback({prompt: true});
});
window.addEventListener('pageshow', event => {
  if (event.persisted) restoreChoices();
});

// A claim citation may point at a collapsed source detail. Reveal it before
// scrolling; also support direct deep links and browser back/forward.
function revealClaim(hash, scroll = false) {
  let id;
  try { id = decodeURIComponent(hash.slice(1)); } catch { return; }
  if (!/^(evidence|claim)-/.test(id)) return;
  const target = get(id);
  if (!target) return;
  for (let node = target; node; node = node.parentElement) {
    if (node.tagName === 'DETAILS') node.open = true;
  }
  if (scroll) requestAnimationFrame(() => target.scrollIntoView({block: 'start'}));
}
for (const link of all('a[href^="#evidence-"], a[href^="#claim-"]')) {
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    revealClaim(link.hash);
  });
}
if (location.hash) revealClaim(location.hash, true);
window.addEventListener('hashchange', () => revealClaim(location.hash, true));

for (const link of all('a[href="#offline"]')) {
  link.addEventListener('click', () => {
    if (get('offline')) get('offline').open = true;
  });
}
if (location.hash === '#offline' && get('offline')) get('offline').open = true;
all('[data-js-only]').forEach(el => { el.hidden = false; });
