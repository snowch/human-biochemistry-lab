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
  root.innerHTML = `
    <p class="receptor-badge">Interactive model · fictional values</p>
    <p>Two fictional tissues receive the same signal. Move the sliders, then compare the selected responses and the curve. All values are model indices, not concentrations or measured responses.</p>
    <fieldset class="receptor-controls">
      <legend>Change the model inputs</legend>
      <div class="receptor-control">
        <label for="${id}-signal">Shared signal level <span data-value="signal" aria-hidden="true"></span></label>
        <input id="${id}-signal" data-input="signal" type="range" min="0" max="${LIMITS.signal}" step="1" aria-describedby="${id}-signal-note">
        <span class="receptor-range-labels" aria-hidden="true"><span>0</span><span>20</span></span>
        <small id="${id}-signal-note">Arbitrary signal index (0–20)</small>
      </div>
      <div class="receptor-control">
        <label for="${id}-availabilityA">Receptor availability — tissue A <span data-value="availabilityA" aria-hidden="true"></span></label>
        <input id="${id}-availabilityA" data-input="availabilityA" type="range" min="0" max="${LIMITS.availability}" step="1" aria-describedby="${id}-a-note">
        <span class="receptor-range-labels" aria-hidden="true"><span>0</span><span>10</span></span>
        <small id="${id}-a-note">Arbitrary receptor availability index (0–10)</small>
      </div>
      <div class="receptor-control">
        <label for="${id}-availabilityB">Receptor availability — tissue B <span data-value="availabilityB" aria-hidden="true"></span></label>
        <input id="${id}-availabilityB" data-input="availabilityB" type="range" min="0" max="${LIMITS.availability}" step="1" aria-describedby="${id}-b-note">
        <span class="receptor-range-labels" aria-hidden="true"><span>0</span><span>10</span></span>
        <small id="${id}-b-note">Arbitrary receptor availability index (0–10)</small>
      </div>
      <button type="button" data-reset>Reset model</button>
    </fieldset>
    <div class="receptor-result">
      <h3>Selected responses</h3>
      <p class="receptor-status" role="status" aria-live="polite" aria-atomic="true"></p>
      <div class="receptor-table-wrap" role="region" aria-label="Selected responses table" tabindex="0">
        <table>
          <caption>Values at signal level <span data-selected-signal></span> (arbitrary indices)</caption>
          <thead><tr><th scope="col">Tissue</th><th scope="col">Available receptors (index)</th><th scope="col">Fraction occupied</th><th scope="col">Response (index)</th></tr></thead>
          <tbody>
            <tr><th scope="row">A</th><td data-current="A-availability"></td><td data-current="A-fraction"></td><td data-current="A-response"></td></tr>
            <tr><th scope="row">B</th><td data-current="B-availability"></td><td data-current="B-fraction"></td><td data-current="B-response"></td></tr>
          </tbody>
        </table>
      </div>
    </div>
    <figure class="receptor-figure">
      <figcaption><strong>How signal level changes the response</strong><br>Curve values are calculated using the current receptor availability in each tissue.</figcaption>
      <div class="receptor-legend" aria-hidden="true"><span><span class="receptor-legend-a"></span> Tissue A (solid / circle)</span><span><span class="receptor-legend-b"></span> Tissue B (dashed / diamond)</span></div>
      <svg class="receptor-plot" viewBox="0 0 400 230" role="img" aria-labelledby="${id}-plot-title ${id}-plot-desc"></svg>
      <p class="receptor-plot-note">The curve may flatten: increasing the signal further gives smaller gains as more receptors are already occupied. Equal curves may overlap.</p>
      <details>
        <summary>Read chart values as a table</summary>
        <p>Sampled model levels and your selected value. Numbers are rounded to two decimal places.</p>
        <div class="receptor-table-wrap" role="region" aria-label="Response curve table" tabindex="0">
          <table>
            <caption>Calculated responses across representative signal levels (arbitrary indices)</caption>
            <thead><tr><th scope="col">Signal level</th><th scope="col">Tissue A</th><th scope="col">Tissue B</th></tr></thead>
            <tbody data-chart-values></tbody>
          </table>
        </div>
      </details>
    </figure>
    <div class="receptor-assumptions">
      <h3>What this model assumes</h3>
      <ul>
        <li>Both fictional tissues see the same signal. Receptors in both have the same fixed binding behaviour. At signal index ${HALF_SATURATION}, half of the available receptors are occupied if any receptors are available. With none, the occupied fraction is not applicable.</li>
        <li>Occupied fraction = signal level ÷ (signal level + ${HALF_SATURATION}). Response index = receptor availability × occupied fraction.</li>
        <li>Real cells may have different receptors, downstream pathways, changing receptor availability or responses not proportional to occupancy. This model leaves those out; it does not predict any real tissue, measurement, effect or clinical outcome.</li>
      </ul>
    </div>`;
  const inputs = Object.fromEntries([...root.querySelectorAll('[data-input]')].map((el) => [el.dataset.input, el]));
  const status = root.querySelector('.receptor-status');
  const plot = root.querySelector('.receptor-plot');
  const table = root.querySelector('[data-chart-values]');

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
    const series = responseSeries(settings);
    for (const key of ['A', 'B']) {
      const points = series.map((point) => `${x(point.signal).toFixed(2)},${y(point[key].response).toFixed(2)}`).join(' ');
      nodes.push(svgElement('polyline', { points, class: `receptor-curve-${key.toLowerCase()}`, fill: 'none' }));
    }
    nodes.push(svgElement('circle', { cx: x(result.signal), cy: y(result.A.response), r: 5, class: 'receptor-marker-a' }));
    const bx = x(result.signal), by = y(result.B.response);
    nodes.push(svgElement('path', { d: `M${bx} ${by-7}l7 7l-7 7l-7 -7Z`, class: 'receptor-marker-b' }));
    plot.replaceChildren(...nodes);
  }

  function render() {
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
    else explanation = `At the same signal level, tissue ${result.A.response > result.B.response ? 'A' : 'B'} responds more because more receptors are available in this model.`;
    status.textContent = `Tissue A: ${number(result.A.response)}. Tissue B: ${number(result.B.response)}. ${explanation}`;
    draw(settings, result);
    const levels = [...new Set([0, 2, 4, 10, 20, result.signal])].sort((a, b) => a - b);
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
  }

  function reset() {
    for (const [key, value] of Object.entries(resetReceptors())) inputs[key].value = value;
    render();
  }

  for (const input of Object.values(inputs)) input.addEventListener('input', render);
  root.querySelector('[data-reset]').addEventListener('click', reset);
  reset();
  host.replaceChildren(root);
  host.dataset.receptorMounted = 'true';
}

[...document.querySelectorAll('[data-receptor-lab]')].forEach((host, index) => {
  try { mount(host, index); }
  catch (error) { console.error('Could not load the receptor model; retaining static example.', error); }
});
