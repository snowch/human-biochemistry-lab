/**
 * Discrete teaching model for Chapter 2. The signed levels, reference,
 * increments, and step count have no physical or biological units.
 * This is not a model of a particular human regulatory process.
 */
export const LAST_STEP = 24;
export const DISTURBANCE_STEP = 3;
export const REFERENCE_STEP = 12;
export const STRENGTHS = Object.freeze({ off: 0, weak: 0.25, strong: 0.6 });
export const DEFAULT_SETTINGS = Object.freeze({
  disturbance: 4,
  referenceChange: 0,
  strength: 'strong',
  delay: 2,
});

export function resetFeedback() {
  return { ...DEFAULT_SETTINGS };
}

function choice(value, allowed, name) {
  if (!allowed.includes(value)) throw new RangeError(`${name} must be one of ${allowed.join(', ')}`);
  return value;
}

function validateSettings(settings) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new TypeError('Feedback model settings must be an object');
  }
  return {
    disturbance: choice(settings.disturbance, [-4, 4], 'Disturbance'),
    referenceChange: choice(settings.referenceChange, [-2, 0, 2], 'Reference change'),
    strength: choice(settings.strength, ['off', 'weak', 'strong'], 'Strength'),
    delay: choice(settings.delay, [0, 1, 2], 'Delay'),
  };
}

/**
 * One scenario uses prior stored error. The next model level equals the
 * previous level, minus gain times observed error, plus the disturbance if
 * this is the disturbance step. A delay of zero uses the previous step,
 * the latest level available when calculating a new step. A delay of one
 * uses the step before that. Prehistory starts at zero error.
 */
function nextLevel(rows, step, key, gain, delay, disturbance) {
  const observed = rows[step - 1 - delay];
  const error = observed === undefined ? 0 : observed[key] - observed.reference;
  return rows[step - 1][key] - gain * error + disturbance;
}

/**
 * Calculate the two scenarios side by side. Scenario A has a fixed weak
 * feedback gain and no delay. Scenario B uses the learner's settings.
 * Both scenarios share the exact same reference and disturbance.
 * @param {{disturbance: -4|4, referenceChange: -2|0|2, strength:'off'|'weak'|'strong', delay:0|1|2}} settings
 */
export function compareFeedback(settings) {
  const validated = validateSettings(settings);
  const rows = [{ step: 0, reference: 0, A: 0, B: 0, disturbance: 0 }];
  for (let step = 1; step <= LAST_STEP; step++) {
    const reference = step < REFERENCE_STEP ? 0 : validated.referenceChange;
    const disturbance = step === DISTURBANCE_STEP ? validated.disturbance : 0;
    rows.push({
      step,
      reference,
      A: nextLevel(rows, step, 'A', STRENGTHS.weak, 0, disturbance),
      B: nextLevel(rows, step, 'B', STRENGTHS[validated.strength], validated.delay, disturbance),
      disturbance,
    });
  }
  return { settings: validated, rows };
}

export function formatIndex(number) {
  if (typeof number !== 'number' || !Number.isFinite(number)) throw new TypeError('Model index must be finite');
  const fixed = number.toFixed(2);
  return fixed === '-0.00' ? '0.00' : fixed;
}
