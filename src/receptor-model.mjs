/**
 * A tiny deterministic teaching model for Chapter 1.
 * All values are arbitrary model indices, not measurements or parameters
 * for a real biological system. No timing, specific molecules, or clinical
 * interpretations are represented.
 */
export const HALF_SATURATION = 2;
export const LIMITS = Object.freeze({ signal: 20, availability: 10 });
export const DEFAULT_SETTINGS = Object.freeze({ signal: 4, availabilityA: 8, availabilityB: 3 });

function index(value, name, maximum) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maximum) {
    throw new RangeError(`${name} must be a finite number between 0 and ${maximum}`);
  }
  return value;
}

/**
 * Simulates two fictional target tissues sharing a signal. For simplicity,
 * they have the same fixed receptor affinity and the same linear coupling
 * between occupied-receptor index and response.
 * @param {{signal:number, availabilityA:number, availabilityB:number}} settings
 */
export function calculateReceptors(settings) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new TypeError('Receptor model settings must be an object');
  }
  const signal = index(settings.signal, 'Signal', LIMITS.signal);
  const availabilityA = index(settings.availabilityA, 'Availability A', LIMITS.availability);
  const availabilityB = index(settings.availabilityB, 'Availability B', LIMITS.availability);
  const fractionIfPresent = signal / (signal + HALF_SATURATION);
  function tissue(availability) {
    return {
      availability,
      occupiedFraction: availability === 0 ? null : fractionIfPresent,
      response: availability * fractionIfPresent,
    };
  }
  return { signal, fractionIfPresent, A: tissue(availabilityA), B: tissue(availabilityB) };
}

/** Returns a new default state; callers never mutate shared defaults. */
export function resetReceptors() {
  return { ...DEFAULT_SETTINGS };
}

/**
 * Sample the same equations as the interactive control for the response plot
 * and its numeric table. End points are included.
 */
export function responseSeries(settings, levels = Array.from({ length: 81 }, (_, i) => i / 4)) {
  const validated = calculateReceptors(settings);
  if (!Array.isArray(levels) || levels.length === 0) throw new TypeError('Levels must be a non-empty array');
  return levels.map((signal) => calculateReceptors({
    signal,
    availabilityA: validated.A.availability,
    availabilityB: validated.B.availability,
  }));
}
