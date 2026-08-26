export const normalCdf = (x) => {
  // Abramowitz and Stegun approximation; accurate enough for displayed option values.
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.sqrt(2);
  const t = 1 / (1 + 0.3275911 * z);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z));
  return 0.5 * (1 + sign * erf);
};

export const clamp = (number, min, max) => Math.min(Math.max(number, min), max);
