import { config } from '../config.js';

/** 1 when all lookbacks match, 0 when their range reaches their average, null with fewer than two. */
function volatilityStability(historicalVolatility) {
  const values = Object.values(historicalVolatility ?? {}).filter((value) => Number.isFinite(value) && value > 0);
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.max(0, 1 - (Math.max(...values) - Math.min(...values)) / mean);
}

export function calculateConfidence({ liquidity, option, historicalVolatility, eventRisk, eventRiskStatus = 'unknown' }) {
  let score = 0;
  const reasons = { positive: [], caution: [] };
  const weights = config.confidence;
  const stability = volatilityStability(historicalVolatility);
  score += weights.volatilityStability * (stability ?? 0);
  if (stability === null) reasons.caution.push('Too little price history is available to judge whether volatility is stable.');
  else if (stability >= 0.7) reasons.positive.push('Realized volatility is consistent across the lookback periods.');
  else reasons.caution.push('Realized volatility differs meaningfully between lookback periods.');
  const liquidityPoints = { 'Very High': 1, High: 0.85, Moderate: 0.6, Low: 0.3, 'Very Low': 0 }[liquidity.classification] ?? 0;
  score += weights.liquidity * liquidityPoints;
  if (liquidityPoints >= 0.85) reasons.positive.push('Quote liquidity is strong.');
  else reasons.caution.push('Liquidity limits confidence in the displayed market price.');
  const complete = [option.bid, option.ask, option.impliedVolatility, option.openInterest].filter(Number.isFinite).length / 4;
  score += weights.dataCompleteness * complete;
  if (complete < 0.75) reasons.caution.push('Some key option-quote fields are unavailable.');
  const hv90 = historicalVolatility?.[90];
  if (Number.isFinite(hv90) && Number.isFinite(option.impliedVolatility)) {
    score += weights.volatilityEvidence;
    reasons.positive.push('A 90-day realized-volatility comparison is available.');
  } else reasons.caution.push('Historical volatility evidence is incomplete.');
  const days = option.daysToExpiration;
  const timeFactor = days >= 14 && days <= 180 ? 1 : days > 0 ? 0.5 : 0;
  score += weights.timeToExpiry * timeFactor;
  if (days < 7) reasons.caution.push('Very short time to expiration increases sensitivity to small input changes.');
  if (eventRiskStatus === 'after-expiry') score += weights.eventRisk;
  else if (eventRiskStatus === 'before-expiry') reasons.caution.push(eventRisk ?? 'Earnings are scheduled before this option expires.');
  else reasons.caution.push('The next earnings date is unknown, so event risk cannot be ruled out.');
  return { score: Math.round(Math.max(0, Math.min(100, score))), ...reasons };
}
