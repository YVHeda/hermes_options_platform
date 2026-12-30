import test from 'node:test';
import assert from 'node:assert/strict';
import { americanTree, blackScholes } from '../public/pricing.js';
import { priceForExerciseStyle } from '../src/valuation/exercise-style.js';

test('browser pricing matches the server models', () => {
  for (const style of ['american', 'european']) for (const type of ['call', 'put'])
    for (const days of [0, 0.1, 7.25, 365, 900]) for (const volatility of [0.01, 0.2, 1.5])
      for (const strike of [50, 100, 200]) for (const dividendYield of [0, 0.03]) {
        const input = { spot: 100, strike, time: days / 365, rate: 0.0425, volatility, dividendYield, type };
        const browser = style === 'american' ? americanTree(input) : blackScholes(input);
        const server = priceForExerciseStyle(input, style);
        assert.ok(Math.abs(browser - server) < 1e-6, `${style} ${type} ${days}d vol ${volatility} strike ${strike}: ${browser} vs ${server}`);
      }
});
