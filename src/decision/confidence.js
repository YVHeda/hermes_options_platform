import { config } from '../config.js';

export function calculateConfidence({ consensus, liquidity, option, historicalVolatility, eventRisk }) {
  let score = 0;
  const reasons = { positive: [], caution: [] };
  const weights = config.confidence;
  const agreement = consensus.dispersion === null ? 0 : Math.max(0, 1 - consensus.dispersion / 0.25);
  score += weights.modelAgreement * agreement;
  if (agreement >= 0.7) reasons.positive.push('The valuation models are closely aligned.');
  else reasons.caution.push('Model estimates are meaningfully dispersed.');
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
  if (eventRisk) { score += 0; reasons.caution.push(eventRisk); } else score += weights.eventRisk;
  return { score: Math.round(Math.max(0, Math.min(100, score))), ...reasons };
}
