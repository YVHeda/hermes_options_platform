/** Centralized application configuration. Values are deliberately visible to users. */
export const config = Object.freeze({
  valuation: {
    defaultRiskFreeRate: 0.0425,
    defaultDividendYield: 0,
    binomialSteps: 300,
    dayCountBasis: 365,
  },
  marketPrice: { maxLastTradeAgeDays: 4 },
  mispricing: {
    undervaluedThreshold: 0.08,
    overvaluedThreshold: -0.08,
  },
  liquidity: {
    veryHigh: { maxSpreadPct: 0.04, minVolume: 500, minOpenInterest: 2000 },
    high: { maxSpreadPct: 0.08, minVolume: 100, minOpenInterest: 500 },
    moderate: { maxSpreadPct: 0.15, minVolume: 20, minOpenInterest: 100 },
    low: { maxSpreadPct: 0.30, minVolume: 1, minOpenInterest: 1 },
  },
  confidence: {
    volatilityStability: 25,
    liquidity: 25,
    dataCompleteness: 20,
    volatilityEvidence: 15,
    timeToExpiry: 8,
    eventRisk: 7,
  },
  volatility: { lookbacks: [20, 30, 60, 90] },
  cache: { ttlMs: 60_000 },
});
