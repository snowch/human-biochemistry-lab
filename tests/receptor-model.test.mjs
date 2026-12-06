import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReceptors, resetReceptors, responseSeries, DEFAULT_SETTINGS, HALF_SATURATION, LIMITS } from '../src/receptor-model.mjs';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`);

test('default scenario has exact expected responses in arbitrary model units', () => {
  const result = calculateReceptors(DEFAULT_SETTINGS);
  close(result.fractionIfPresent, 2 / 3);
  close(result.A.occupiedFraction, 2 / 3);
  close(result.B.occupiedFraction, 2 / 3);
  close(result.A.response, 16 / 3);
  close(result.B.response, 2);
});

test('no signal means no response even with receptors present', () => {
  const result = calculateReceptors({ ...DEFAULT_SETTINGS, signal: 0 });
  assert.equal(result.A.response, 0);
  assert.equal(result.B.response, 0);
  assert.equal(result.A.occupiedFraction, 0);
});

test('no available receptor means no response; occupied fraction is not applicable', () => {
  const result = calculateReceptors({ ...DEFAULT_SETTINGS, availabilityA: 0 });
  assert.equal(result.A.response, 0);
  assert.equal(result.A.occupiedFraction, null);
  close(result.B.response, 2);
});

test('half-saturation, monotonically increasing bounded response, diminishing increments', () => {
  const series = responseSeries(DEFAULT_SETTINGS, [0, HALF_SATURATION, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
  close(series[1].fractionIfPresent, .5);
  series.forEach((point, i) => {
    for (const key of ['A', 'B']) {
      assert.ok(point[key].response >= 0 && point[key].response <= point[key].availability);
      if (i > 0) assert.ok(point[key].response > series[i - 1][key].response);
      if (i > 1) assert.ok(point[key].response - series[i - 1][key].response < series[i - 1][key].response - series[i - 2][key].response);
    }
  });
});

test('response comparison depends on receptor availability, not different signal levels', () => {
  const equal = calculateReceptors({ signal: 4, availabilityA: 5, availabilityB: 5 });
  assert.deepEqual(equal.A, equal.B);
  const largerB = calculateReceptors({ signal: 4, availabilityA: 2, availabilityB: 8 });
  close(largerB.B.response, largerB.A.response * 4);
  assert.equal(largerB.A.occupiedFraction, largerB.B.occupiedFraction);
});

test('all integer settings are deterministic and bounded', () => {
  for (let signal = 0; signal <= LIMITS.signal; signal++) {
    for (let availabilityA = 0; availabilityA <= LIMITS.availability; availabilityA++) {
      for (let availabilityB = 0; availabilityB <= LIMITS.availability; availabilityB++) {
        const params = { signal, availabilityA, availabilityB };
        const result = calculateReceptors(params);
        assert.deepEqual(result, calculateReceptors(params));
        for (const key of ['A', 'B']) {
          assert.ok(result[key].response >= 0 && result[key].response <= result[key].availability);
          if (result[key].occupiedFraction !== null) assert.ok(result[key].occupiedFraction >= 0 && result[key].occupiedFraction <= 1);
        }
      }
    }
  }
});

test('reset returns an unshared, unchanged default object', () => {
  const first = resetReceptors();
  first.signal = 20;
  assert.deepEqual(resetReceptors(), DEFAULT_SETTINGS);
  assert.notStrictEqual(resetReceptors(), resetReceptors());
});

test('rejects nonnumeric, nonfinite and out-of-range settings', () => {
  for (const key of ['signal', 'availabilityA', 'availabilityB']) {
    for (const value of [NaN, Infinity, -Infinity, -1, '4', null, undefined, true, {}]) {
      assert.throws(() => calculateReceptors({ ...DEFAULT_SETTINGS, [key]: value }), RangeError);
    }
    assert.throws(() => calculateReceptors({ ...DEFAULT_SETTINGS, [key]: key === 'signal' ? 21 : 11 }), RangeError);
  }
  for (const value of [null, [], 'settings', undefined]) assert.throws(() => calculateReceptors(value), TypeError);
  assert.throws(() => responseSeries(DEFAULT_SETTINGS, [0, NaN]), RangeError);
  assert.throws(() => responseSeries(DEFAULT_SETTINGS, []), TypeError);
});

test('plot series is generated from the same model as selected values', () => {
  const series = responseSeries(DEFAULT_SETTINGS);
  assert.equal(series.length, 81);
  assert.equal(series[0].signal, 0);
  assert.equal(series.at(-1).signal, LIMITS.signal);
  for (const point of series) assert.deepEqual(point, calculateReceptors({ ...DEFAULT_SETTINGS, signal: point.signal }));
});
