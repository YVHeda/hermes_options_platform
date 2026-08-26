export function buildConsensus(models) {
  const valid = models.filter((model) => Number.isFinite(model.value));
  if (!valid.length) return { estimatedValue: null, low: null, high: null, dispersion: null, models: [] };
  const values = valid.map((model) => model.value);
  const estimatedValue = values.reduce((sum, value) => sum + value, 0) / values.length;
  const low = Math.min(...values);
  const high = Math.max(...values);
  return { estimatedValue, low, high, dispersion: estimatedValue ? (high - low) / estimatedValue : null, models: valid };
}
