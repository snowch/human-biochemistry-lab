import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareFeedback, resetFeedback, formatIndex, DEFAULT_SETTINGS, STRENGTHS,
  LAST_STEP, DISTURBANCE_STEP, REFERENCE_STEP,
} from '../src/feedback-model.mjs';

const settings = (changes = {}) => ({ ...DEFAULT_SETTINGS, ...changes });
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`);

test('default traces start together and the disturbance is applied once', () => {
  const { rows } = compareFeedback(DEFAULT_SETTINGS);
  assert.equal(rows.length, LAST_STEP + 1);
  assert.deepEqual(rows[0], { step: 0, reference: 0, A: 0, B: 0, disturbance: 0 });
  assert.equal(rows[2].A, 0);
  assert.equal(rows[2].B, 0);
  assert.deepEqual(rows[DISTURBANCE_STEP], { step: 3, reference: 0, A: 4, B: 4, disturbance: 4 });
  assert.deepEqual(rows.filter(row => row.disturbance !== 0).map(row => row.step), [DISTURBANCE_STEP]);
});

test('off feedback keeps a displaced level even if the reference changes', () => {
  for (const delay of [0, 1, 2]) {
    const { rows } = compareFeedback(settings({ strength: 'off', referenceChange: -2, delay }));
    for (const row of rows.filter(row => row.step >= DISTURBANCE_STEP)) assert.equal(row.B, 4);
    assert.equal(rows[REFERENCE_STEP].reference, -2);
    assert.notEqual(rows[LAST_STEP].A, 4);
  }
});

test('weak, no-delay Scenario B is identical to fixed Scenario A', () => {
  const { rows } = compareFeedback(settings({ strength: 'weak', delay: 0 }));
  for (const row of rows) assert.equal(row.A, row.B);
});

test('strong, no-delay feedback changes the level faster toward the fixed reference in this model', () => {
  const { rows } = compareFeedback(settings({ delay: 0 }));
  close(rows[4].A, 3);
  close(rows[4].B, 1.6);
  close(rows[5].B, .64);
  for (const row of rows.filter(row => row.step > DISTURBANCE_STEP)) {
    assert.ok(row.B >= 0 && row.B < row.A);
  }
});

test('two-step delay postpones the first correction and can overshoot the reference', () => {
  const { rows } = compareFeedback(DEFAULT_SETTINGS);
  assert.equal(rows[4].B, 4);
  assert.equal(rows[5].B, 4);
  close(rows[6].B, 1.6);
  close(rows[7].B, -.8);
  close(rows[9].B, -4.16);
  close(rows[LAST_STEP].B, 3.6399616);
  assert.ok(rows.at(-1).A < .02 && rows.at(-1).A > 0);
});

test('a later reference change uses stored error, not instant teleportation of the level', () => {
  const shifted = compareFeedback(settings({ referenceChange: 2, delay: 2 })).rows;
  const fixed = compareFeedback(DEFAULT_SETTINGS).rows;
  for (let step = 0; step < REFERENCE_STEP; step++) {
    assert.deepEqual(shifted[step], fixed[step]);
  }
  assert.equal(shifted[REFERENCE_STEP].reference, 2);
  assert.equal(shifted[REFERENCE_STEP].A, fixed[REFERENCE_STEP].A);
  assert.equal(shifted[REFERENCE_STEP].B, fixed[REFERENCE_STEP].B);
  close(shifted[REFERENCE_STEP + 1].A - fixed[REFERENCE_STEP + 1].A, STRENGTHS.weak * 2);
  assert.equal(shifted[REFERENCE_STEP + 1].B, fixed[REFERENCE_STEP + 1].B);
  assert.equal(shifted[REFERENCE_STEP + 2].B, fixed[REFERENCE_STEP + 2].B);
  close(shifted[REFERENCE_STEP + 3].B - fixed[REFERENCE_STEP + 3].B, STRENGTHS.strong * 2);
});

test('negative disturbances and reversed reference changes reflect the signed traces', () => {
  const positive = compareFeedback(settings({ referenceChange: 2 })).rows;
  const negative = compareFeedback(settings({ referenceChange: -2, disturbance: -4 })).rows;
  for (let i = 0; i <= LAST_STEP; i++) {
    for (const field of ['A', 'B', 'disturbance', 'reference']) close(positive[i][field], -negative[i][field]);
  }
});

test('all valid scenarios are deterministic, finite, bounded and follow the stated recurrence', () => {
  for (const disturbance of [-4, 4]) for (const referenceChange of [-2, 0, 2]) {
    for (const strength of Object.keys(STRENGTHS)) for (const delay of [0, 1, 2]) {
      const options = { disturbance, referenceChange, strength, delay };
      const result = compareFeedback(options);
      assert.deepEqual(result, compareFeedback(options));
      result.rows.forEach((row, step, rows) => {
        assert.equal(row.step, step);
        assert.equal(row.reference, step < REFERENCE_STEP ? 0 : referenceChange);
        assert.equal(row.disturbance, step === DISTURBANCE_STEP ? disturbance : 0);
        for (const key of ['A', 'B']) {
          assert.ok(Number.isFinite(row[key]) && Math.abs(row[key]) <= 8);
          if (step === 0) continue;
          const gain = STRENGTHS[key === 'A' ? 'weak' : strength];
          const prior = rows[step - 1 - (key === 'A' ? 0 : delay)];
          const error = prior ? prior[key] - prior.reference : 0;
          close(row[key], rows[step - 1][key] - gain * error + row.disturbance);
        }
      });
    }
  }
});

test('reset is deterministic and does not return a mutable shared object', () => {
  const changed = resetFeedback();
  changed.disturbance = -4;
  assert.deepEqual(resetFeedback(), DEFAULT_SETTINGS);
  assert.notStrictEqual(resetFeedback(), resetFeedback());
});

test('strictly rejects omitted, invalid, nonfinite and string representations of numeric input', () => {
  for (const invalid of [undefined, null, [], 'settings', 4]) assert.throws(() => compareFeedback(invalid), TypeError);
  for (const [key, invalidValues] of Object.entries({
    disturbance: [NaN, Infinity, -Infinity, null, undefined, 0, -8, 8, '4'],
    referenceChange: [-4, 1, 4, '2', undefined, NaN, Infinity, null],
    strength: ['medium', 0.6, 'constructor', '', NaN, undefined, null],
    delay: [-1, 3, 1.5, '2', NaN, Infinity, undefined, null],
  })) for (const value of invalidValues) assert.throws(() => compareFeedback(settings({ [key]: value })), RangeError);
});

test('consistent table/fallback formatting preserves sign and explains rounding', () => {
  const { rows } = compareFeedback(DEFAULT_SETTINGS);
  assert.equal(formatIndex(rows.at(-1).A), '0.01');
  assert.equal(formatIndex(rows.at(-1).B), '3.64');
  assert.equal(formatIndex(rows[9].B), '-4.16');
  assert.equal(formatIndex(-0.0001), '0.00');
  assert.throws(() => formatIndex(NaN), TypeError);
});
