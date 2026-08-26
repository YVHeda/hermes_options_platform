import test from 'node:test';
import assert from 'node:assert/strict';
import { realizedVolatility } from '../src/analytics/historical-volatility.js';
import { classifyMispricing } from '../src/decision/mispricing.js';
import { calculateConfidence } from '../src/decision/confidence.js';
import { evaluateScenario } from '../src/analytics/scenarios.js';

test('realized volatility is deterministic for a valid price series', () => {
  const prices = Array.from({ length: 31 }, (_, i) => 100 * Math.exp(i * 0.001));
  const result = realizedVolatility(prices, 30);
  assert.ok(result !== null && result < 1e-10);
});

test('mispricing direction uses centralized threshold semantics', () => {
  assert.equal(classifyMispricing(11, 10).classification, 'Potentially Undervalued');
  assert.equal(classifyMispricing(9, 10).classification, 'Potentially Overvalued');
  assert.equal(classifyMispricing(10.2, 10).classification, 'Approximately Fairly Valued');
});

test('confidence is bounded to 0 through 100', () => {
  const result = calculateConfidence({
    consensus: { dispersion: 0.01 }, liquidity: { classification: 'Very High' },
    option: { bid: 1, ask: 1.1, impliedVolatility: 0.2, openInterest: 1000, daysToExpiration: 30 }, historicalVolatility: { 90: 0.2 }, eventRisk: null,
  });
  assert.ok(result.score >= 0 && result.score <= 100);
});

test('scenario evaluator reprices with changed assumptions', () => {
  const result = evaluateScenario({ spot: 100, strike: 100, time: 30 / 365, rate: 0.04, volatility: 0.2, type: 'call' }, 3, { name: 'Bull', spotChange: 0.1, volatilityChange: 0, days: 30 });
  assert.ok(result.theoreticalValue > 3);
});
