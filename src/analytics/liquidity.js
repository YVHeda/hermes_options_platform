import { config } from '../config.js';

export function analyzeLiquidity(option) {
  const mid = option.mid ?? option.last;
  const spread = option.bid !== null && option.ask !== null ? option.ask - option.bid : null;
  const spreadPct = spread !== null && mid > 0 ? spread / mid : null;
  const volume = option.volume ?? 0;
  const openInterest = option.openInterest ?? 0;
  const tier = Object.entries(config.liquidity).find(([, rule]) =>
    spreadPct !== null && spreadPct <= rule.maxSpreadPct && volume >= rule.minVolume && openInterest >= rule.minOpenInterest,
  )?.[0] || 'veryLow';
  const labels = { veryHigh: 'Very High', high: 'High', moderate: 'Moderate', low: 'Low', veryLow: 'Very Low' };
  const warnings = [];
  if (spreadPct === null) warnings.push('No two-sided quote is available, so the spread cannot be assessed.');
  if (spreadPct !== null && spreadPct > 0.15) warnings.push('The bid/ask spread is wide; apparent mispricing may be unreliable.');
  if (openInterest < 20) warnings.push('Open interest is limited.');
  if (volume === 0) warnings.push('No reported trading volume is available for this contract.');
  return { classification: labels[tier], spread, spreadPct, volume, openInterest, volumeToOi: openInterest > 0 ? volume / openInterest : null, warnings };
}
