import {
  compareFeedback, resetFeedback, formatIndex, LAST_STEP, DISTURBANCE_STEP, REFERENCE_STEP,
} from './feedback-model.mjs';

const svgNS = 'http://www.w3.org/2000/svg';
const svgElement = (tag, attrs, content) => {
  const element = document.createElementNS(svgNS, tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
  if (content !== undefined) element.textContent = content;
  return element;
};
const titleCase = (value) => value.charAt(0).toUpperCase() + value.slice(1);
const signed = (value) => value > 0 ? '+' + value : String(value).replace('-', '−');

function draw(plot, id, rows, settings) {
  const x = (step) => 43 + (step / LAST_STEP) * 384;
  const y = (level) => 208 - ((level + 8) / 16) * 192;
  const nodes = [
    svgElement('title', { id: id + '-chart-title' }, 'Fictional regulated level over time in two scenarios'),
    svgElement('desc', { id: id + '-chart-desc' }, `One shared disturbance at step ${DISTURBANCE_STEP} moves both levels by ${signed(settings.disturbance)}. The shared reference ${settings.referenceChange === 0 ? 'remains zero' : 'changes to ' + signed(settings.referenceChange) + ' at step ' + REFERENCE_STEP}. Scenario A has weak feedback and no delay. Scenario B has ${settings.strength} feedback and delay ${settings.delay}. At the final step, A is ${formatIndex(rows.at(-1).A)}, B is ${formatIndex(rows.at(-1).B)} and the reference is ${formatIndex(rows.at(-1).reference)}. The calculated values table provides every point.`),
  ];
  for (const tick of [-8, -4, 0, 4, 8]) {
    nodes.push(svgElement('line', { x1: x(0), x2: x(LAST_STEP), y1: y(tick), y2: y(tick), class: 'feedback-grid' }));
    nodes.push(svgElement('text', { x: x(0)-8, y: y(tick)+4, 'text-anchor': 'end' }, String(tick).replace('-', '−')));
  }
  for (const tick of [0, 3, 6, 12, 18, 24]) {
    nodes.push(svgElement('line', { x1: x(tick), x2: x(tick), y1: y(-8), y2: y(-8)+4, class: 'feedback-axis' }));
    nodes.push(svgElement('text', { x: x(tick), y: y(-8)+19, 'text-anchor': 'middle' }, tick));
  }
  nodes.push(svgElement('path', { d: `M${x(0)} ${y(8)}V${y(-8)}H${x(LAST_STEP)}`, class: 'feedback-axis', fill: 'none' }));
  nodes.push(svgElement('text', { x: (x(0)+x(LAST_STEP))/2, y: 249, 'text-anchor': 'middle' }, 'Model time step (index)'));
  nodes.push(svgElement('text', { transform: 'translate(13 112) rotate(-90)', 'text-anchor': 'middle' }, 'Level (index)'));
  const events = settings.referenceChange === 0 ? [DISTURBANCE_STEP] : [DISTURBANCE_STEP, REFERENCE_STEP];
  for (const step of events) {
    nodes.push(svgElement('line', { x1: x(step), x2: x(step), y1: y(8), y2: y(-8), class: 'feedback-event' }));
  }
  // Reference changes abruptly at a selected discrete step. The other lines join
  // calculated samples to guide the eye; their intervening values are not data.
  let referencePath = `M${x(0)} ${y(rows[0].reference)}`;
  for (const row of rows.slice(1)) referencePath += `H${x(row.step)}V${y(row.reference)}`;
  nodes.push(svgElement('path', { d: referencePath, class: 'feedback-reference', fill: 'none' }));
  for (const scenario of ['A', 'B']) {
    nodes.push(svgElement('polyline', {
      points: rows.map(row => `${x(row.step).toFixed(2)},${y(row[scenario]).toFixed(2)}`).join(' '),
      class: 'feedback-trace-' + scenario.toLowerCase(), fill: 'none',
    }));
  }
  plot.replaceChildren(...nodes);
}

function overshoot(rows, key, settings) {
  return rows.find(row =>
    row.step > DISTURBANCE_STEP &&
    (settings.referenceChange === 0 || row.step < REFERENCE_STEP) &&
    Math.sign(settings.disturbance) * (row[key] - row.reference) < -1e-9);
}

function renderTable(table, rows) {
  const fragment = document.createDocumentFragment();
  for (const row of rows) {
    const tr = document.createElement('tr');
    tr.dataset.feedbackStep = row.step;
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = row.step;
    if (row.disturbance !== 0) th.setAttribute('aria-label', row.step + ' (disturbance)');
    if (row.step === REFERENCE_STEP && row.reference !== 0) th.setAttribute('aria-label', row.step + ' (new reference)');
    if (row.disturbance !== 0 || (row.step === REFERENCE_STEP && row.reference !== 0)) tr.className = 'feedback-event-row';
    tr.append(th);
    for (const key of ['reference', 'disturbance', 'A', 'B']) {
      const td = document.createElement('td');
      td.dataset.feedbackValue = key;
      td.textContent = formatIndex(row[key]);
      tr.append(td);
    }
    fragment.append(tr);
  }
  table.replaceChildren(fragment);
}

function mount(host, sequence) {
  const id = 'feedback-' + sequence;
  const root = document.createElement('div');
  root.className = 'feedback-explorer';
  const lessonId = host.dataset.lessonId;
  const storageKey = lessonId ? `human-biochemistry-lab:explorer:v1:feedback:${lessonId}` : null;
  root.innerHTML = `
    <p class="feedback-purpose"><strong>Explore your own comparison.</strong> Does stronger correction necessarily bring a level closer to its reference sooner when there is a delay? Keep the disturbance and reference fixed while comparing strength or delay. Choose a different direction or reference change to see whether your comparison still holds.</p>
    <p class="feedback-caveat">Fictional signed model indices and update steps, not bodily measurements or predictions.</p>
    <div class="feedback-workspace">
      <fieldset class="feedback-controls">
        <legend>Choose model inputs</legend>
        <p class="feedback-fixed"><span class="feedback-key-a" aria-hidden="true"></span> A is fixed: weak feedback, no delay. Choose B's feedback; both share the disturbance and reference.</p>
        <div class="feedback-control-grid">
          <div class="feedback-control">
            <label for="${id}-disturbance">Disturbance direction</label>
            <select id="${id}-disturbance" data-feedback-input="disturbance" aria-describedby="${id}-events">
              <option value="4">Up (+4)</option>
              <option value="-4">Down (−4)</option>
            </select>
          </div>
          <div class="feedback-control">
            <label for="${id}-reference">Reference change</label>
            <select id="${id}-reference" data-feedback-input="referenceChange" aria-label="Reference change at step ${REFERENCE_STEP}" aria-describedby="${id}-events">
              <option value="0">None (0)</option>
              <option value="2">Up (+2)</option>
              <option value="-2">Down (−2)</option>
            </select>
          </div>
          <div class="feedback-control">
            <label for="${id}-strength">B feedback strength</label>
            <select id="${id}-strength" data-feedback-input="strength" aria-label="Scenario B feedback strength">
              <option value="off">Off (0)</option>
              <option value="weak">Weak (0.25)</option>
              <option value="strong">Strong (0.60)</option>
            </select>
          </div>
          <div class="feedback-control">
            <label for="${id}-delay">B delay</label>
            <select id="${id}-delay" data-feedback-input="delay" aria-label="Scenario B delay">
              <option value="0">0 steps</option>
              <option value="1">1 step</option>
              <option value="2">2 steps</option>
            </select>
          </div>
        </div>
      </fieldset>
      <div class="feedback-result">
        <p class="feedback-selected-summary" data-feedback-summary role="status" aria-live="polite" aria-atomic="true"></p>
        <figure class="feedback-figure">
          <figcaption>Level and reference over model time</figcaption>
          <div class="feedback-legend" aria-hidden="true">
            <span><span class="feedback-key-a"></span> A (solid)</span>
            <span><span class="feedback-key-b"></span> B (dashed)</span>
            <span><span class="feedback-key-reference"></span> Reference (dotted)</span>
          </div>
          <svg data-feedback-chart class="feedback-chart" viewBox="0 0 440 254" role="img" aria-labelledby="${id}-chart-title ${id}-chart-desc"></svg>
          <p class="feedback-note" id="${id}-events" data-feedback-events></p>
        </figure>
      </div>
    </div>
    <div class="feedback-reset"><button type="button" data-feedback-reset>Reset model</button></div>
    <div class="feedback-interpretation">
      <p data-feedback-overshoot></p>
      <p data-feedback-reference></p>
    </div>
    <details data-feedback-table>
      <summary>Read all calculated values as a table</summary>
      <p>Each row is a calculated model step, not continuous data; plotted lines may overlap. Values are rounded to two decimal places; 0.00 may be a small nonzero value.</p>
      <div class="feedback-table-wrap" tabindex="0" role="region" aria-label="Feedback model values table">
        <table>
          <caption>Every model step (arbitrary indices). Ref. = reference; pulse = one-time disturbance.</caption>
          <thead><tr><th scope="col">Step</th><th scope="col">Ref.</th><th scope="col">Pulse</th><th scope="col">A</th><th scope="col">B</th></tr></thead>
          <tbody data-feedback-values></tbody>
        </table>
      </div>
    </details>
    <details class="feedback-assumptions">
      <summary>Model formula and assumptions</summary>
      <ul>
        <li>The system updates in steps. At each step, the next level equals the previous level minus feedback strength times the observed difference (level minus reference), plus the disturbance if it occurs at that step.</li>
        <li>Without delay, the model uses the previous step's difference. With delay, it uses the stored difference from one or two additional steps earlier. Before step zero, the stored difference is zero.</li>
        <li>The reference is prescribed. It may change at step ${REFERENCE_STEP}, but the model does not explain why a real system's regulated range might shift.</li>
        <li>These are abstract, signed model indices and simplified rules. Living systems have interacting signals, changing ranges, variable delays and many other influences. This model cannot predict a person's response, physical measurements, or clinical outcomes.</li>
      </ul>
    </details>
    <p class="feedback-storage" data-explorer-storage>Fictional settings are kept in this tab’s browser session, when storage is available. Reset clears this explorer.</p>`;

  const inputs = Object.fromEntries([...root.querySelectorAll('[data-feedback-input]')].map(el => [el.dataset.feedbackInput, el]));
  const plot = root.querySelector('[data-feedback-chart]');
  const table = root.querySelector('[data-feedback-values]');
  const storageNote = root.querySelector('[data-explorer-storage]');

  function storageUnavailable() {
    storageNote.textContent = 'Settings cannot be restored after leaving or reloading this page. Reset still works here.';
  }

  function savedSettings() {
    if (!storageKey) return resetFeedback();
    let raw;
    try { raw = sessionStorage.getItem(storageKey); }
    catch { storageUnavailable(); return resetFeedback(); }
    if (raw === null) return resetFeedback();
    try {
      const stored = JSON.parse(raw);
      if (!stored || Object.keys(stored).length !== 4) throw new TypeError('Invalid stored feedback settings');
      return compareFeedback(stored).settings;
    } catch {
      try { sessionStorage.removeItem(storageKey); } catch { storageUnavailable(); }
      return resetFeedback();
    }
  }

  function persist(settings) {
    if (!storageKey) return;
    try {
      if (settings === null) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify({
        disturbance: settings.disturbance, referenceChange: settings.referenceChange,
        strength: settings.strength, delay: settings.delay,
      }));
    } catch { storageUnavailable(); }
  }
  function render(save = true) {
    const settings = {
      disturbance: Number(inputs.disturbance.value),
      referenceChange: Number(inputs.referenceChange.value),
      strength: inputs.strength.value,
      delay: Number(inputs.delay.value),
    };
    const { rows } = compareFeedback(settings);
    const last = rows.at(-1);
    const distance = key => formatIndex(Math.abs(last[key] - last.reference));
    const delayLabel = settings.delay === 0 ? 'no delay' : settings.delay + '-step delay';
    root.querySelector('[data-feedback-summary]').textContent =
      `B: ${titleCase(settings.strength)}, ${delayLabel}. Distance from reference at step ${LAST_STEP}: A ${distance('A')}, B ${distance('B')} (rounded).`;
    root.querySelector('[data-feedback-events]').textContent =
      `Disturbance: ${signed(settings.disturbance)} at step ${DISTURBANCE_STEP}. Reference: ${settings.referenceChange === 0 ? 'fixed at 0' : '0 until step ' + REFERENCE_STEP + ', then ' + signed(settings.referenceChange)}.`;
    const crossed = overshoot(rows, 'B', settings);
    const rangeText = settings.referenceChange === 0 ? 'in these steps' : 'before the reference change';
    let explanation;
    if (settings.strength === 'off') {
      explanation = 'Scenario B has no corrective feedback in this model. After the one-time disturbance, its level stays displaced; changing the reference alone does not move it.';
    } else if (crossed) {
      explanation = `Scenario B crosses to the other side of the initial reference at step ${crossed.step}. This is overshoot. Correction uses a stored difference, so it can continue in a direction after the current level has passed the reference.`;
    } else {
      explanation = `Scenario B does not cross to the other side of the initial reference ${rangeText}. Compare the traces and final distances; a stronger correction in one setting does not guarantee quicker recovery when delay changes.`;
    }
    root.querySelector('[data-feedback-overshoot]').textContent = explanation;
    root.querySelector('[data-feedback-reference]').textContent =
      settings.referenceChange === 0
        ? 'The reference stays fixed in this run. A smaller distance from it means the model level is nearer the chosen reference, not that a person is healthier.'
        : 'The reference moves during this run. The level need not jump with it; the model applies correction according to an observed difference. Compare distance from the new reference, rather than insisting on a return to zero.';
    draw(plot, id, rows, settings);
    renderTable(table, rows);
    if (save) persist(settings);
  }
  function setInputs(settings) {
    for (const [key, value] of Object.entries(settings)) inputs[key].value = value;
    render(false);
  }

  function reset() {
    persist(null);
    setInputs(resetFeedback());
  }

  for (const input of Object.values(inputs)) input.addEventListener('change', () => render());
  root.querySelector('[data-feedback-reset]').addEventListener('click', reset);
  setInputs(savedSettings());
  host.replaceChildren(root);
  host.dataset.feedbackMounted = 'true';
}

[...document.querySelectorAll('[data-feedback-lab]')].forEach((host, index) => {
  try { mount(host, index); }
  catch (error) { console.error('Could not load the feedback model; retaining the static example.', error); }
});
