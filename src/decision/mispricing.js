import { config } from '../config.js';

export function classifyMispricing(theoreticalValue, marketPrice, thresholds = config.mispricing) {
  if (!Number.isFinite(marketPrice) || marketPrice <= 0) {
    return { absolute: null, percentage: null, classification: 'Not available', reason: 'A valid market price is required for comparison.' };
  }
  if (!Number.isFinite(theoreticalValue)) {
    return { absolute: null, percentage: null, classification: 'Not available', reason: 'No volatility estimate independent of the option price is available, so fair value cannot be compared.' };
  }
  const absolute = theoreticalValue - marketPrice;
  const percentage = absolute / marketPrice;
  const classification = percentage >= thresholds.undervaluedThreshold
    ? 'Potentially Undervalued'
    : percentage <= thresholds.overvaluedThreshold
      ? 'Potentially Overvalued'
      : 'Approximately Fairly Valued';
  return { absolute, percentage, classification, thresholds };
}
