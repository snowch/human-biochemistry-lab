import { calculateReceptors, resetReceptors, responseSeries, HALF_SATURATION, LIMITS } from './receptor-model.mjs';

const svgNS = 'http://www.w3.org/2000/svg';
const number = (n) => n.toFixed(2);
const percent = (n) => n === null ? 'Not applicable (no receptors)' : `${(n * 100).toFixed(1)}%`;

function svgElement(tag, attrs, content) {
  const el = document.createElementNS(svgNS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  if (content !== undefined) el.textContent = content;
  return el;
}

function mount(host, sequence) {
  const id = `receptor-${sequence}`;
  const root = document.createElement('div');
  root.className = 'receptor-explorer';
  const lessonId = host.dataset.lessonId;
  const storageKey = lessonId ? `human-biochemistry-lab:explorer:v1:receptor:${lessonId}` : null;
  root.innerHTML = `
    <p class="receptor-purpose"><strong>Explore your own comparison.</strong> Can identical signals produce different model responses? Choose receptor availability for each tissue, holding the signal fixed, or vary the signal while holding receptors fixed. Compare how much the response changes over two signal intervals of your choice.</p>
    <p class="receptor-caveat">Fictional model indices, not real concentrations, measurements or predictions.</p>
    <div class="receptor-workspace">
      <fieldset class="receptor-controls">
        <legend>Choose model inputs</legend>
        <div class="receptor-control">
          <label for="${id}-signal">Shared signal level <span data-value="signal" aria-hidden="true"></span></label>
          <input id="${id}-signal" data-input="signal" type="range" min="0" max="${LIMITS.signal}" step="1">
        </div>
        <div class="receptor-control">
          <label for="${id}-availabilityA">Receptors — tissue A <span data-value="availabilityA" aria-hidden="true"></span></label>
          <input id="${id}-availabilityA" data-input="availabilityA" type="range" min="0" max="${LIMITS.availability}" step="1">
        </div>
        <div class="receptor-control">
          <label for="${id}-availabilityB">Receptors — tissue B <span data-value="availabilityB" aria-hidden="true"></span></label>
          <input id="${id}-availabilityB" data-input="availabilityB" type="range" min="0" max="${LIMITS.availability}" step="1">
        </div>
      </fieldset>
      <div class="receptor-result">
        <p class="receptor-status" role="status" aria-live="polite" aria-atomic="true"></p>
        <figure class="receptor-figure">
          <figcaption>Response across signal levels; markers show the selected signal.</figcaption>
          <div class="receptor-legend" aria-hidden="true"><span><span class="receptor-legend-a"></span> A (solid / circle)</span><span><span class="receptor-legend-b"></span> B (dashed / diamond)</span></div>
          <svg class="receptor-plot" viewBox="0 0 400 230" role="img" aria-labelledby="${id}-plot-title ${id}-plot-desc"></svg>
        </figure>
      </div>
    </div>
    <div class="receptor-reset"><button type="button" data-reset>Reset model</button></div>
    <p class="receptor-plot-note">Compare gains over equal signal intervals. A flattening curve shows smaller additional responses; equal curves may overlap.</p>
    <details class="receptor-data">
      <summary>Read selected results and all chart values</summary>
      <div class="receptor-table-wrap" role="region" aria-label="Selected responses table" tabindex="0">
        <table>
          <caption>Values at signal level <span data-selected-signal></span> (available receptors and response are model indices; occupied is a fraction)</caption>
          <thead><tr><th scope="col">Tissue</th><th scope="col">Available</th><th scope="col">Occupied</th><th scope="col">Response</th></tr></thead>
          <tbody>
            <tr><th scope="row">A</th><td data-current="A-availability"></td><td data-current="A-fraction"></td><td data-current="A-response"></td></tr>
            <tr><th scope="row">B</th><td data-current="B-availability"></td><td data-current="B-fraction"></td><td data-current="B-response"></td></tr>
          </tbody>
        </table>
      </div>
      <p>All whole-number signal levels from the slider appear below so that both ends of any interval stay visible. Response values are rounded to two decimal places.</p>
      <div class="receptor-table-wrap" role="region" aria-label="Response curve table" tabindex="0">
        <table>
          <caption>Calculated responses at every selectable signal level (arbitrary indices)</caption>
          <thead><tr><th scope="col">Signal</th><th scope="col">Tissue A</th><th scope="col">Tissue B</th></tr></thead>
          <tbody data-chart-values></tbody>
        </table>
      </div>
    </details>
    <details class="receptor-assumptions">
      <summary>Model formula and assumptions</summary>
      <ul>
        <li>Both fictional tissues see the same signal. Receptors in both have the same fixed binding behaviour. At signal index ${HALF_SATURATION}, half of the available receptors are occupied if any receptors are available. With none, the occupied fraction is not applicable.</li>
        <li>Occupied fraction = signal level ÷ (signal level + ${HALF_SATURATION}). Response index = receptor availability × occupied fraction.</li>
        <li>Real cells may have different receptors, downstream pathways, changing receptor availability or responses not proportional to occupancy. This model leaves those out; it does not predict any real tissue, measurement, effect or clinical outcome.</li>
      </ul>
    </details>
    <p class="receptor-storage" data-explorer-storage>Fictional settings are kept in this tab’s browser session, when storage is available. Reset clears this explorer.</p>`;
  const inputs = Object.fromEntries([...root.querySelectorAll('[data-input]')].map((el) => [el.dataset.input, el]));
  const status = root.querySelector('.receptor-status');
  const plot = root.querySelector('.receptor-plot');
  const table = root.querySelector('[data-chart-values]');
  const levels = Array.from({ length: LIMITS.signal + 1 }, (_, level) => level);
  const storageNote = root.querySelector('[data-explorer-storage]');

  function storageUnavailable() {
    storageNote.textContent = 'Settings cannot be restored after leaving or reloading this page. Reset still works here.';
  }

  function savedSettings() {
    if (!storageKey) return resetReceptors();
    let raw;
    try { raw = sessionStorage.getItem(storageKey); }
    catch { storageUnavailable(); return resetReceptors(); }
    if (raw === null) return resetReceptors();
    try {
      const settings = JSON.parse(raw);
      if (!settings || Object.keys(settings).length !== 3 ||
          !['signal', 'availabilityA', 'availabilityB'].every(key => Number.isInteger(settings[key]))) {
        throw new TypeError('Invalid stored receptor settings');
      }
      calculateReceptors(settings);
      return settings;
    } catch {
      // Unrecognised or invalid stored state never reaches the controls.
      try { sessionStorage.removeItem(storageKey); } catch { storageUnavailable(); }
      return resetReceptors();
    }
  }

  function persist(settings) {
    if (!storageKey) return;
    try {
      if (settings === null) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify({
        signal: settings.signal, availabilityA: settings.availabilityA, availabilityB: settings.availabilityB,
      }));
    } catch { storageUnavailable(); }
  }

  function draw(settings, result) {
    const x = (signal) => 43 + signal / LIMITS.signal * 340;
    const y = (response) => 187 - response / LIMITS.availability * 173;
    const nodes = [
      svgElement('title', { id: `${id}-plot-title` }, 'Fictional receptor response against signal level'),
      svgElement('desc', { id: `${id}-plot-desc` }, `Both curves are bounded by receptor availability. At selected signal ${result.signal}, tissue A response is ${number(result.A.response)} and tissue B response is ${number(result.B.response)}. The curves and the numeric table use the same equations.`),
    ];
    for (const tick of [0, 2, 4, 6, 8, 10]) {
      nodes.push(svgElement('line', { x1: x(0), y1: y(tick), x2: x(20), y2: y(tick), class: 'receptor-gridline' }));
      nodes.push(svgElement('text', { x: x(0) - 8, y: y(tick) + 4, 'text-anchor': 'end' }, tick));
    }
    for (const tick of [0, 5, 10, 15, 20]) {
      nodes.push(svgElement('line', { x1: x(tick), y1: y(0), x2: x(tick), y2: y(0) + 4, class: 'receptor-axis' }));
      nodes.push(svgElement('text', { x: x(tick), y: y(0) + 17, 'text-anchor': 'middle' }, tick));
    }
    nodes.push(svgElement('path', { d: `M${x(0)} ${y(10)}V${y(0)}H${x(20)}`, class: 'receptor-axis', fill: 'none' }));
    nodes.push(svgElement('text', { x: (x(0) + x(20)) / 2, y: 225, 'text-anchor': 'middle' }, 'Signal level (index)'));
    nodes.push(svgElement('text', { transform: 'translate(12 101) rotate(-90)', 'text-anchor': 'middle' }, 'Response (index)'));
    nodes.push(svgElement('line', { x1: x(result.signal), y1: y(10), x2: x(result.signal), y2: y(0), class: 'receptor-selected-line' }));
    const series = responseSeries(settings, levels);
    for (const key of ['A', 'B']) {
      const points = series.map((point) => `${x(point.signal).toFixed(2)},${y(point[key].response).toFixed(2)}`).join(' ');
      nodes.push(svgElement('polyline', { points, class: `receptor-curve-${key.toLowerCase()}`, fill: 'none' }));
    }
    nodes.push(svgElement('circle', { cx: x(result.signal), cy: y(result.A.response), r: 5, class: 'receptor-marker-a' }));
    const bx = x(result.signal), by = y(result.B.response);
    nodes.push(svgElement('path', { d: `M${bx} ${by-7}l7 7l-7 7l-7 -7Z`, class: 'receptor-marker-b' }));
    plot.replaceChildren(...nodes);
  }

  function render(save = true) {
    const settings = Object.fromEntries(Object.entries(inputs).map(([key, el]) => [key, el.valueAsNumber]));
    const result = calculateReceptors(settings);
    for (const [key, value] of Object.entries(settings)) {
      root.querySelector(`[data-value="${key}"]`).textContent = value;
    }
    root.querySelector('[data-selected-signal]').textContent = result.signal;
    for (const key of ['A', 'B']) {
      root.querySelector(`[data-current="${key}-availability"]`).textContent = result[key].availability;
      root.querySelector(`[data-current="${key}-fraction"]`).textContent = percent(result[key].occupiedFraction);
      root.querySelector(`[data-current="${key}-response"]`).textContent = number(result[key].response);
    }
    let explanation;
    if (result.signal === 0) explanation = 'No signal, so neither tissue responds in this model.';
    else if (result.A.availability === 0 && result.B.availability === 0) explanation = 'Neither tissue has available receptors, so neither responds in this model.';
    else if (result.A.response === result.B.response) explanation = 'With equal receptor availability, the two responses match in this model.';
    else explanation = `Tissue ${result.A.response > result.B.response ? 'A' : 'B'} has more receptors, so its model response is larger.`;
    status.textContent = `Signal ${result.signal}: A ${number(result.A.response)}, B ${number(result.B.response)}. ${explanation}`;
    draw(settings, result);
    const rows = responseSeries(settings, levels).map((point) => {
      const row = document.createElement('tr');
      if (point.signal === result.signal) row.className = 'receptor-selected-row';
      const level = document.createElement('th');
      level.scope = 'row';
      level.textContent = `${point.signal}${point.signal === result.signal ? ' (selected)' : ''}`;
      row.append(level);
      for (const key of ['A', 'B']) {
        const cell = document.createElement('td');
        cell.textContent = number(point[key].response);
        row.append(cell);
      }
      return row;
    });
    table.replaceChildren(...rows);
    if (save) persist(settings);
  }

  function setInputs(settings) {
    for (const [key, value] of Object.entries(settings)) inputs[key].value = value;
    render(false);
  }

  function reset() {
    persist(null);
    setInputs(resetReceptors());
  }

  for (const input of Object.values(inputs)) input.addEventListener('input', () => render());
  root.querySelector('[data-reset]').addEventListener('click', reset);
  setInputs(savedSettings());
  host.replaceChildren(root);
  host.dataset.receptorMounted = 'true';
}

[...document.querySelectorAll('[data-receptor-lab]')].forEach((host, index) => {
  try { mount(host, index); }
  catch (error) { console.error('Could not load the receptor model; retaining static example.', error); }
});
