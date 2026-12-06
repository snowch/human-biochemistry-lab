/**
 * Server-rendered worked comparisons. The same markup is the primary learning
 * path with or without JavaScript; it is never replaced by an explorer.
 * Every number and plot is computed by the original dimensionless models.
 */
import { calculateReceptors, responseSeries } from '../src/receptor-model.mjs';
import { compareFeedback, formatIndex } from '../src/feedback-model.mjs';

const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const n = formatIndex;
const signed = x => x > 0 ? '+' + x : String(x);
const json = value => escape(JSON.stringify(value));
const row = (head, cells, attrs='') => '<tr ' + attrs + '><th scope="row">' + escape(head) + '</th>' + cells.map(cell=>'<td>'+cell+'</td>').join('') + '</tr>';
const table = (caption, headers, rows) => `<div class="worked-table" role="region" aria-label="${escape(caption)}" tabindex="0"><table><caption>${escape(caption)}</caption><thead><tr>${headers.map(h=>'<th scope="col">'+escape(h)+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
const modelNote = '<p class="worked-note">Calculated teaching model. Values are arbitrary numbers, not measured concentrations, receptor counts, temperatures, real time or personal predictions. Values are rounded for reading.</p>';

function receptorRow(label, settings) {
  const r = calculateReceptors(settings);
  return row(label, [escape(settings.signal), escape(settings.availabilityA)+ ' / ' + n(r.A.response), escape(settings.availabilityB)+' / '+n(r.B.response)],
    `data-receptor-settings="${json(settings)}"`);
}
function receptorTable(caption, entries) {
  return table(caption, ['Case','Signal','A: available / response','B: available / response'],
    entries.map(([label,signal,availabilityA,availabilityB])=>receptorRow(label,{signal,availabilityA,availabilityB})));
}
function receptorCurve() {
  const values = responseSeries({signal:4,availabilityA:8,availabilityB:8},Array.from({length:81},(_,i)=>i/4));
  const x = v => 41+v/20*281;
  const y = v => 149-v/8*126;
  const points = values.map(r=>x(r.signal).toFixed(2)+','+y(r.A.response).toFixed(2)).join(' ');
  const marks = [0,4,16,20].map(signal=>{
    const r=calculateReceptors({signal,availabilityA:8,availabilityB:8});
    return `<circle class="worked-point" cx="${x(signal).toFixed(2)}" cy="${y(r.A.response).toFixed(2)}" r="3.4"/>`;
  }).join('');
  return `<figure class="worked-figure"><svg class="worked-chart" viewBox="0 0 340 190" role="img" aria-label="Computed receptor response curve with availability fixed at eight; response rises rapidly at low signal and flattens at higher signal. Rounded values follow in the table.">
    ${[0,2,4,6,8].map(v=>`<line class="worked-gridline" x1="${x(0)}" y1="${y(v)}" x2="${x(20)}" y2="${y(v)}"/><text class="worked-axis-text" x="33" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}
    ${[0,4,8,12,16,20].map(v=>`<text class="worked-axis-text" x="${x(v)}" y="165" text-anchor="middle">${v}</text>`).join('')}
    <path class="worked-axis" d="M41 23V149H322" fill="none"/><polyline class="worked-trace-a" fill="none" points="${points}"/>${marks}
    <text class="worked-axis-text" x="182" y="184" text-anchor="middle">Signal (arbitrary number)</text>
    <text class="worked-axis-text" transform="translate(11 86) rotate(-90)" text-anchor="middle">Response</text>
  </svg><figcaption>Same receptor availability (8) throughout. The four marked points are the values compared below.</figcaption></figure>`;
}
function saturationTable() {
  const signals=[0,4,16,20];
  const rows=signals.map(signal=>{
    const r=calculateReceptors({signal,availabilityA:8,availabilityB:8});
    return row(signal, [(r.A.occupiedFraction*100).toFixed(1)+'%', n(r.A.response)],
      `data-receptor-settings="${json({signal,availabilityA:8,availabilityB:8})}" data-saturation-row`);
  });
  const value = signal=>calculateReceptors({signal,availabilityA:8,availabilityB:8}).A.response;
  return table('Values at the four marked signal levels',['Signal','Fraction occupied','Response'],rows)+
    `<p class="worked-comparison"><strong>Equal increase in signal (+4):</strong> response rises by ${n(value(4)-value(0))} from 0 to 4, but by only ${n(value(20)-value(16))} from 16 to 20.</p>`;
}

function diagramRoutes() {
  return `<div class="worked-grid route-grid" aria-label="Two communication routes">
    <figure class="worked-figure worked-card">
      <h3>Endocrine route</h3>
      <svg class="worked-diagram" viewBox="0 0 320 157" role="img" aria-label="An endocrine cell releases signals into blood, which carries them towards a distant target cell.">
        <defs><marker id="endocrine-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L9 5L1 9" fill="none" class="diagram-arrow"/></marker></defs>
        <rect x="7" y="31" width="81" height="53" rx="25" class="diagram-cell"/>
        <text x="47" y="53" class="diagram-label" text-anchor="middle">Endocrine</text><text x="47" y="68" class="diagram-label" text-anchor="middle">cell</text>
        <rect x="107" y="37" width="102" height="42" rx="16" class="diagram-vessel"/>
        <path d="M88 58H107M115 58H199M209 58H235" marker-end="url(#endocrine-arrow)" class="diagram-path" fill="none"/>
        <circle cx="134" cy="53" r="5" class="diagram-signal"/><circle cx="163" cy="65" r="5" class="diagram-signal"/><circle cx="190" cy="53" r="5" class="diagram-signal"/>
        <rect x="238" y="31" width="75" height="53" rx="25" class="diagram-cell"/><text x="275" y="53" class="diagram-label" text-anchor="middle">Distant</text><text x="275" y="68" class="diagram-label" text-anchor="middle">target</text>
        <text x="158" y="24" class="diagram-label" text-anchor="middle">Blood flow</text>
        <text x="160" y="108" class="diagram-caption" text-anchor="middle">Messenger enters the circulation</text>
        <circle cx="100" cy="132" r="5" class="diagram-signal"/><text x="110" y="136" class="diagram-caption">Chemical messenger</text>
      </svg>
      <figcaption>Norepinephrine released into the blood by cells of the adrenal gland acts as a hormone.</figcaption>
    </figure>
    <figure class="worked-figure worked-card">
      <h3>Synaptic route</h3>
      <svg class="worked-diagram" viewBox="0 0 320 157" role="img" aria-label="A neuron terminates near a target cell and releases signals across the local synaptic gap.">
        <defs><marker id="synaptic-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L9 5L1 9" fill="none" class="diagram-arrow"/></marker></defs>
        <rect x="8" y="35" width="76" height="45" rx="22" class="diagram-cell"/><path d="M84 57H115Q142 57 151 36H173V80H151Q142 57 115 57" class="diagram-cell"/>
        <rect x="221" y="26" width="92" height="63" rx="29" class="diagram-cell"/>
        <text x="46" y="61" class="diagram-label" text-anchor="middle">Neuron</text><text x="267" y="54" class="diagram-label" text-anchor="middle">Nearby</text><text x="267" y="69" class="diagram-label" text-anchor="middle">target</text>
        <circle cx="185" cy="46" r="5" class="diagram-signal"/><circle cx="194" cy="66" r="5" class="diagram-signal"/><circle cx="208" cy="51" r="5" class="diagram-signal"/>
        <path d="M177 81H216" marker-end="url(#synaptic-arrow)" class="diagram-path" fill="none"/>
        <text x="197" y="22" class="diagram-label" text-anchor="middle">Gap</text>
        <text x="160" y="108" class="diagram-caption" text-anchor="middle">Messenger crosses a local junction</text>
        <circle cx="100" cy="132" r="5" class="diagram-signal"/><text x="110" y="136" class="diagram-caption">Chemical messenger</text>
      </svg>
      <figcaption>Norepinephrine released by a neuron near a target can act as a neurotransmitter.</figcaption>
    </figure>
  </div><p class="worked-note">Conceptual route diagrams, not to scale. The same molecule can have different roles; these pictures do not compare concentrations or transmission speeds.</p>`;
}

function thyroidDiagram() {
  return `<figure class="worked-figure concept-figure">
    <svg class="worked-diagram thyroid-diagram" viewBox="0 0 340 292" role="img" aria-label="Qualitative thyroid feedback loop. Hypothalamus signals stimulate the pituitary; pituitary TSH stimulates the thyroid; thyroid hormones can restrain earlier hypothalamic and pituitary signalling.">
      <defs>
        <marker id="thyroid-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L9 5L1 9" fill="none" class="diagram-arrow"/></marker>
        <marker id="thyroid-bar" markerWidth="7" markerHeight="9" refX="1" refY="4.5" orient="auto"><path d="M1 0V9" class="diagram-inhibit" fill="none" stroke-width="1.7"/></marker>
      </defs>
      ${[['Hypothalamus',7],['Pituitary',82],['Thyroid',157],['Thyroid hormones',232]].map(([title,y])=>`<rect x="15" y="${y}" width="180" height="45" rx="12" class="diagram-cell"/><text x="105" y="${y+27}" text-anchor="middle" class="diagram-label">${title}</text>`).join('')}
      <path d="M105 52V80" marker-end="url(#thyroid-arrow)" class="diagram-path" fill="none"/><path d="M105 127V155" marker-end="url(#thyroid-arrow)" class="diagram-path" fill="none"/><path d="M105 202V230" marker-end="url(#thyroid-arrow)" class="diagram-path" fill="none"/>
      <text x="117" y="68" class="diagram-caption">Signal</text><text x="117" y="143" class="diagram-caption">TSH</text><text x="117" y="218" class="diagram-caption">Release</text>
      <path d="M195 255H316V29H201" marker-end="url(#thyroid-bar)" class="diagram-inhibit" fill="none"/>
      <path d="M316 104H201" marker-end="url(#thyroid-bar)" class="diagram-inhibit" fill="none"/>
      <text x="253" y="171" class="diagram-caption" text-anchor="middle">Restrains</text><text x="253" y="185" class="diagram-caption" text-anchor="middle">earlier</text><text x="253" y="199" class="diagram-caption" text-anchor="middle">signals</text>
    </svg>
    <figcaption>Qualitative thyroid feedback loop: forward signals stimulate release, while thyroid hormones can restrain earlier signalling (return lines ending in bars). Simplified mechanism, not anatomy, a concentration forecast or a complete account of thyroid function.</figcaption>
  </figure>`;
}
function tissueDiagram() {
  return `<figure class="worked-figure tissue-diagram" role="group" aria-label="Adrenaline can act through different receptor subtypes in different target tissues.">
    <div class="diagram-source"><strong>Adrenaline in blood</strong><br><small>Same chemical signal</small></div>
    <div class="worked-grid tissue-branches">
      <div class="worked-card"><div class="diagram-branch-arrow" aria-hidden="true">↓</div><svg viewBox="0 0 100 65" role="img" aria-label="Stylised heart" class="tissue-icon"><path d="M50 58C38 48 12 32 12 19C12 6 30 2 40 11L50 21L60 11C70 2 88 6 88 19C88 32 62 48 50 58Z" class="diagram-cell"/><path d="M18 32H34L40 21L47 43L55 29H80" fill="none" class="diagram-path"/></svg><h3>Heart tissue</h3><p><strong>Beta-1 receptors</strong><br>Can support faster heartbeat.</p></div>
      <div class="worked-card"><div class="diagram-branch-arrow" aria-hidden="true">↓</div><svg viewBox="0 0 100 65" role="img" aria-label="Stylised airway cross-section" class="tissue-icon"><circle cx="50" cy="32" r="28" class="diagram-cell"/><circle cx="50" cy="32" r="18" class="diagram-vessel"/><path d="M50 31H65M51 31H35M50 32V17M50 32V47" class="diagram-path" fill="none"/></svg><h3>Airway muscle</h3><p><strong>Beta-2 receptors</strong><br>Can cause the airway to widen.</p></div>
    </div><figcaption>Qualitative examples of different tissue effects, not the fictional targets A and B, a dose-response picture, or a prediction for any person.</figcaption>
  </figure>`;
}

const F = (disturbance=4,referenceChange=0,strength='weak',delay=0) => ({disturbance,referenceChange,strength,delay});
const cases = {
 'upward-off': ['Upward disturbance', F(4,0,'off'),[3,8,24],true,['Correction','No correction']],
 'downward-off': ['Downward disturbance', F(-4,0,'off'),[3,8,24],true,['Correction','No correction']],
 'upward-strong': ['Weak vs strong (no delay)',F(4,0,'strong'),[3,4,8],true,['Weak correction','Strong correction']],
 'upward-weak': ['Equal weak feedback',F(4,0,'weak'),[4,8],false,['Weak correction A','Weak correction B']],
 'downward-weak': ['Downward disturbance, equal weak feedback',F(-4,0,'weak'),[3,4,8],false,['Weak correction A','Weak correction B']],
 'strong-no-delay': ['Strong correction, no delay',F(4,0,'strong',0),[3,4,8,24],true,['Weak comparison','Strong, no delay']],
 'strong-delayed': ['Strong correction, two extra steps of delay',F(4,0,'strong',2),[3,4,8,24],true,['Weak comparison','Strong, delayed']],
 'strong-upward-reference': ['Changed reference at step 12',F(4,2,'strong',0),[12,13,24],true,['Weak comparison','Strong, no delay']],
 'unchanged-reference': ['Unchanged reference',F(4,0,'weak',0),[3,12,13],true,['Weak A','Weak B']],
 'downward-reference': ['Downward reference shift',F(4,-2,'weak',0),[3,12,13],true,['Weak A','Weak B']],
 'downward-reference-off': ['Shift without feedback in B',F(4,-2,'off',0),[3,12,13],true,['Correction A','No correction B']],
};
const caseLists = {
 homeostasis:['upward-off','downward-off'],
 'negative-feedback':['upward-strong','upward-weak','downward-weak'],
 'delays-and-changing-baselines':['strong-no-delay','strong-delayed','strong-upward-reference'],
 'adaptation-and-recovery':['unchanged-reference','downward-reference','downward-reference-off'],
};
function feedbackPlot(rows,labels,settings) {
  const x = step=>38+step/24*282;
  const y = value=>80-value/8*63;
  const points = key=>rows.map(r=>x(r.step).toFixed(2)+','+y(r[key]).toFixed(2)).join(' ');
  const refPoints=rows.map((r,i)=> i===0 || r.reference===rows[i-1].reference ? x(r.step).toFixed(2)+','+y(r.reference).toFixed(2) : x(r.step).toFixed(2)+','+y(rows[i-1].reference).toFixed(2)+' '+x(r.step).toFixed(2)+','+y(r.reference).toFixed(2)).join(' ');
  const marker = step=>`<line class="worked-event" x1="${x(step)}" x2="${x(step)}" y1="17" y2="143"/>`;
  return `<figure class="worked-figure"><div class="worked-legend"><span><i class="worked-key-a"></i>${escape(labels[0])} (A)</span><span><i class="worked-key-b"></i>${escape(labels[1])} (B)</span><span><i class="worked-key-reference"></i>Reference</span></div>
    <svg class="worked-chart" viewBox="0 0 340 190" role="img" aria-label="${escape('Calculated levels for '+labels.join(' and ')+', with reference. Rounded selected step values are below in the table.')}">
      ${[-8,-4,0,4,8].map(v=>`<line class="worked-gridline" x1="38" x2="320" y1="${y(v)}" y2="${y(v)}"/><text class="worked-axis-text" x="30" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('')}
      ${[0,3,6,12,18,24].map(v=>`<text class="worked-axis-text" x="${x(v)}" y="161" text-anchor="middle">${v}</text>`).join('')}
      <path class="worked-axis" d="M38 17V143H320" fill="none"/>${marker(3)}${settings.referenceChange?marker(12):''}
      <polyline class="worked-trace-reference" points="${refPoints}" fill="none"/>
      <polyline class="worked-trace-a" points="${points('A')}" fill="none" data-trace="A"/>
      <polyline class="worked-trace-b" points="${points('B')}" fill="none" data-trace="B"/>
      <text class="worked-axis-text" x="178" y="183" text-anchor="middle">Model step (one update)</text><text class="worked-axis-text" transform="translate(10 80) rotate(-90)" text-anchor="middle">Level</text>
    </svg><figcaption>Same scale in every chart. Disturbance at step 3${settings.referenceChange?', reference changes at step 12':''}. Lines join calculated steps; steps are not minutes or other real time.</figcaption></figure>`;
}
function feedbackCase(id) {
  const [title,settings,steps,showPlot,labels] = cases[id];
  const {rows}=compareFeedback(settings);
  const withRef=settings.referenceChange!==0;
  const columns=['Step',...(withRef?['Ref.']:[]),'A','B'];
  const rowFor = r=>row(r.step,[...(withRef?[n(r.reference)]:[]),n(r.A),n(r.B)],`data-feedback-step="${r.step}"`);
  return `<section class="worked-card feedback-case" data-feedback-case="${escape(id)}" data-feedback-settings="${json(settings)}">
    <h3>${escape(title)}</h3><p class="case-description">Disturbance ${signed(settings.disturbance)} at step 3 · ${withRef?'reference 0 → '+signed(settings.referenceChange)+' at step 12':'reference 0 throughout'} · ${escape(labels[0])} (A) / ${escape(labels[1])} (B)</p>
    ${showPlot?feedbackPlot(rows,labels,settings):''}
    ${table('Selected calculated steps',columns,steps.map(step=>rowFor(rows[step])))}
    <details class="worked-details"><summary>All 25 calculated steps</summary>${table('Full calculated values',columns,rows.map(rowFor))}</details>
  </section>`;
}
function keyFeedbackComparison(lesson) {
  // Place values explicitly requested across different cases in one visible
  // table, so a phone reader never has to remember one chart's value while
  // scrolling to the next. Individual charts and complete tables follow.
  const focus = lesson.id==='delays-and-changing-baselines'
    ? {step:7,ids:['strong-no-delay','strong-delayed']}
    : lesson.id==='adaptation-and-recovery'
      ? {step:24,ids:['unchanged-reference','downward-reference','downward-reference-off']}
      : null;
  if(!focus) return '';
  return table('Compare cases directly at step '+focus.step,['Case','Reference','B level'],
    focus.ids.map(id=>{
      const [title,settings]=cases[id];
      const r=compareFeedback(settings).rows[focus.step];
      return row(title,[n(r.reference),n(r.B)],`data-feedback-key-case="${escape(id)}" data-feedback-settings="${json(settings)}" data-feedback-step="${focus.step}"`);
    }));
}
function feedbackWorked(lesson) {
  const ids=caseLists[lesson.id];
  if(!ids) throw new Error('No fixed feedback cases for '+lesson.id);
  const note='<p class="worked-note">All values are calculated, arbitrary model numbers. A always uses the same weak correction with no extra delay. Compare the named conditions; the curves are not human measurements or predictions. Equal traces can overlap.</p>';
  return note+keyFeedbackComparison(lesson)+`<div class="worked-grid feedback-grid">${ids.map(feedbackCase).join('')}</div>`;
}
export function renderConceptIntro(lesson,base) {
  if(lesson.id==='how-a-signal-reaches-a-cell') return `<figure class="worked-figure concept-figure signal-figure"><img src="${escape(base)}assets/communication-diagram.svg" width="360" height="260" alt="Sending cell releases a signal; it reaches targets A and B, but only the matching receptor on A can recognise it."><figcaption>Signal delivery and recognition are separate. A target can respond through a matching receptor; the illustrated nonmatching receptor does not recognise the signal. Conceptual, not to scale.</figcaption></figure>`;
  if(lesson.id==='negative-feedback') return thyroidDiagram();
  return '';
}

export function renderWorkedCase(lesson,base='./') {
  let body;
  switch(lesson.id) {
    case 'how-a-signal-reaches-a-cell':
      body = `<p>Both fictional targets receive the same signal. In each target column, the first number is available matching receptors (model index); the second is the calculated response.</p>`+
        receptorTable('Three cases: delivery and recognition', [['No signal',0,8,3],['Same signal',4,8,3],['B has no matching receptors',4,8,0]])+modelNote;
      break;
    case 'hormones-versus-neurotransmitters':
      body = diagramRoutes();
      break;
    case 'receptors-and-target-cells':
      body=receptorCurve()+saturationTable()+receptorTable('At signal 20, only A changes', [['Equal availability',20,8,8],['Reduced availability in A',20,3,8]])+modelNote;
      break;
    case 'why-one-signal-has-many-effects':
      body=receptorTable('Constant signal 4; availability changes', [['A more',4,8,3],['B more',4,3,8],['Equal',4,5,5]])+modelNote+tissueDiagram();
      break;
    default:
      if(lesson.lab.kind==='feedback')body=feedbackWorked(lesson);
      else throw new Error('No worked case renderer for '+lesson.id);
  }
  return `<div class="worked-example" data-worked-case="${escape(lesson.id)}">${body}</div>`;
}
