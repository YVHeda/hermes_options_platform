import { modelForExerciseStyle } from '../valuation/exercise-style.js';

/** The estimate is the model matching the exercise style, never an average; low and high span all models. */
export function buildConsensus(models, exerciseStyle = 'american') {
  const valid = models.filter((model) => Number.isFinite(model.value));
  const estimatedValue = valid.find((model) => model.id === modelForExerciseStyle(exerciseStyle).id)?.value ?? null;
  if (estimatedValue === null) return { estimatedValue: null, low: null, high: null, dispersion: null, models: [] };
  const values = valid.map((model) => model.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  return { estimatedValue, low, high, dispersion: estimatedValue ? (high - low) / estimatedValue : null, models: valid };
}
