/* Local-only progressive enhancement. No observations or notes are persisted. */
const progressKey = 'human-biochemistry-lab:reading:v1';
const themeKey = 'human-biochemistry-lab:theme:v1';
const lessonIds = (document.body.dataset.lessonIds || '').split(' ').filter(Boolean);
const knownIds = new Set(lessonIds);
const currentLesson = document.body.dataset.currentLesson;
const base = document.body.dataset.base || './';
const all = selector => [...document.querySelectorAll(selector)];
const get = id => document.getElementById(id);

let storageAvailable = true;
function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    storageAvailable = false;
    return null;
  }
}
function writeStored(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    storageAvailable = false;
    return false;
  }
}
function readState() {
  try {
    const saved = JSON.parse(readStored(progressKey));
    const read = Array.isArray(saved?.read) ? saved.read.filter(id => knownIds.has(id)) : [];
    return {
      read: [...new Set(read)],
      lastVisited: knownIds.has(saved?.lastVisited) ? saved.lastVisited : null,
    };
  } catch {
    return { read: [], lastVisited: null };
  }
}
let state = readState();
function saveState() {
  writeStored(progressKey, JSON.stringify(state));
  renderProgress();
}
function renderProgress() {
  const read = new Set(state.read);
  const count = read.size;
  const label = get('progress-label');
  if (label) label.textContent = count + ' of ' + lessonIds.length + ' marked as read';
  if (get('reading-progress')) get('reading-progress').value = count;
  all('[data-read-indicator]').forEach(indicator => {
    indicator.hidden = !read.has(indicator.dataset.readIndicator);
  });
  if (get('mark-read')) get('mark-read').checked = read.has(currentLesson);
  all('[data-start-resume]').forEach(link => {
    const firstUnread = lessonIds.find(id => !read.has(id));
    const lastUnread = state.lastVisited && !read.has(state.lastVisited) ? state.lastVisited : null;
    if (lastUnread || (count > 0 && firstUnread)) {
      link.href = base + 'lessons/' + (lastUnread || firstUnread) + '/';
      link.textContent = 'Resume learning →';
    } else {
      link.href = base + 'lessons/' + lessonIds[0] + '/';
      link.textContent = count === lessonIds.length ? 'Revisit the course →' : 'Start the course →';
    }
  });
  all('[data-progress-storage]').forEach(el => {
    el.textContent = storageAvailable ? '' : 'Browser storage is not available. Reading progress can be kept only on this page until you reload or leave. Export it before leaving if needed.';
  });
}
if (knownIds.has(currentLesson)) {
  state.lastVisited = currentLesson;
  saveState();
} else {
  renderProgress();
}
get('mark-read')?.addEventListener('change', event => {
  const read = new Set(state.read);
  if (event.target.checked) read.add(currentLesson);
  else read.delete(currentLesson);
  state.read = lessonIds.filter(id => read.has(id));
  saveState();
});
get('export-progress')?.addEventListener('click', () => {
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
  if (!window.confirm('Clear reading progress for Human Biochemistry Lab on this browser?')) return;
  state = { read: [], lastVisited: null };
  saveState();
});
// A page restored from the browser's back/forward cache may predate a later
// read-state change. Refresh only saved progress, keeping unsaved page state
// when browser storage has failed.
window.addEventListener('pageshow', event => {
  if (event.persisted && storageAvailable) {
    state = readState();
    if (knownIds.has(currentLesson)) {
      state.lastVisited = currentLesson;
      saveState();
    } else {
      renderProgress();
    }
    applyTheme(readStored(themeKey));
  }
});
window.addEventListener('storage', event => {
  if (event.key === progressKey) {
    state = readState();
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

for (const radio of all('input[name="prediction"]')) {
  radio.addEventListener('change', () => {
    get('prediction-status').textContent = 'Prediction selected. Compare it with the model result below; you can revise it any time.';
  });
}
get('check-form')?.addEventListener('submit', event => {
  event.preventDefault();
  const choice = event.currentTarget.querySelector('input[name="check"]:checked');
  const feedback = get('check-feedback');
  if (!choice) {
    feedback.textContent = 'Choose an answer first, then check it.';
    feedback.dataset.status = 'prompt';
    return;
  }
  const correct = choice.value === event.currentTarget.dataset.correctIndex;
  feedback.dataset.status = correct ? 'correct' : 'incorrect';
  feedback.textContent = (correct ? 'Correct. ' : 'Not quite. ') + choice.dataset.feedback;
});
for (const link of all('a[href="#offline"]')) {
  link.addEventListener('click', () => {
    if (get('offline')) get('offline').open = true;
  });
}
if (location.hash === '#offline' && get('offline')) get('offline').open = true;
all('[data-js-only]').forEach(el => { el.hidden = false; });
