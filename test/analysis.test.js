import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDaysToExpiration, daysToExpiration, expirationInstant } from '../src/domain/expiration.js';
import { createAnalysis } from '../src/services/analysis-service.js';
import { analyzeLiquidity } from '../src/analytics/liquidity.js';
import { config } from '../src/config.js';
import { BinomialTreeModel } from '../src/valuation/binomial-tree.js';
import { BlackScholesModel } from '../src/valuation/black-scholes.js';

const NOW = Date.parse('2026-07-10T14:00:00Z'); // Friday 10:00 EDT
const near = (actual, expected, tolerance) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

/** Closes alternating by a fixed log move, giving a known, steady realized volatility. */
function closes(count, annualVolatility = 0.2) {
  const move = annualVolatility / Math.sqrt(252);
  return Array.from({ length: count }, (_, i) => 100 * Math.exp(i % 2 ? move / 2 : -move / 2));
}

function analyse({ option = {}, ...rest } = {}) {
  return createAnalysis({
    option: {
      ticker: 'TEST', type: 'call', strike: 100, expiration: '2026-08-21', bid: 2.9, ask: 3.1, mid: 3, last: 3,
      volume: 1000, openInterest: 5000, impliedVolatility: 0.3, quoteTimestamp: '2026-07-10T09:59:00', ...option,
    },
    underlying: { price: 100 }, prices: closes(120), now: NOW, ...rest,
  });
}

test('expiration is 16:00 New York in both daylight and standard time', () => {
  assert.equal(expirationInstant('2026-07-17').toISOString(), '2026-07-17T20:00:00.000Z');
  assert.equal(expirationInstant('2026-01-16').toISOString(), '2026-01-16T21:00:00.000Z');
  assert.equal(expirationInstant('2026-03-08').toISOString(), '2026-03-08T20:00:00.000Z');
  assert.equal(expirationInstant('2026-11-01').toISOString(), '2026-11-01T21:00:00.000Z');
  assert.throws(() => expirationInstant('2026-02-30'), /Invalid expiration date/);
});

test('days to expiration are fractional, and calendar days follow New York', () => {
  assert.equal(daysToExpiration('2026-07-17', Date.parse('2026-07-17T13:30:00Z')), 6.5 / 24);
  assert.equal(daysToExpiration('2026-07-17', Date.parse('2026-07-17T20:00:01Z')), 0);
  // 21:30 in New York on 16 July is already 17 July in UTC.
  assert.equal(calendarDaysToExpiration('2026-07-17', Date.parse('2026-07-17T01:30:00Z')), 1);
  assert.equal(calendarDaysToExpiration('2026-07-17', Date.parse('2026-07-17T13:30:00Z')), 0);
  assert.equal(calendarDaysToExpiration('2026-11-02', Date.parse('2026-10-31T16:00:00Z')), 2);
  assert.equal(calendarDaysToExpiration('2026-07-17', Date.parse('2026-07-20T13:30:00Z')), 0);
});

for (const [label, expiration, morning, afternoon] of [
  ['EDT', '2026-07-17', '2026-07-17T13:30:00Z', '2026-07-17T17:00:00Z'],
  ['EST', '2026-01-16', '2026-01-16T14:30:00Z', '2026-01-16T18:00:00Z'],
]) {
  test(`expiry-day contracts keep their remaining hours of value (${label})`, () => {
    for (const [clock, hours] of [[morning, 6.5], [afternoon, 3]]) {
      const result = analyse({ option: { expiration, quoteTimestamp: null }, now: Date.parse(clock) });
      assert.equal(result.option.daysToExpiration, 0);
      near(result.option.timeToExpirationDays, hours / 24, 1e-9);
      near(result.assumptions.time, hours / 24 / 365, 1e-9);
      assert.ok(result.consensus.estimatedValue > 0);
      assert.ok(result.greeks.delta > 0);
    }
  });
}

test('base scenario P/L is near zero for 7-day and 1-year contracts at their model price', () => {
  for (const [expiration, days] of [['2026-07-17', 7.25], ['2027-07-09', 364.25]]) {
    for (const [exerciseStyle, model] of [['american', BinomialTreeModel], ['european', BlackScholesModel]]) {
      const price = model.price({
        spot: 100, strike: 105, type: 'put', time: days / 365, volatility: 0.3,
        rate: config.valuation.defaultRiskFreeRate, dividendYield: 0,
      }, config.valuation.binomialSteps);
      const { scenarios } = analyse({ option: { type: 'put', strike: 105, expiration, exerciseStyle, bid: price, ask: price, mid: price } });
      assert.equal(scenarios.length, 3);
      for (const scenario of scenarios) near(scenario.days, days, 1e-9);
      near(scenarios.find(({ id }) => id === 'base').potentialPnl, 0, 1e-6);
    }
  }
});

test('a scenario cannot assume more time than the contract has left', () => {
  const scenarios = [{ id: 'x', name: 'X', spotChange: 0, volatilityChange: 0, days: 90 }, { id: 'y', name: 'Y', spotChange: 0, volatilityChange: 0, days: 2 }];
  const result = analyse({ option: { expiration: '2026-07-17' }, scenarios });
  near(result.scenarios[0].days, 7.25, 1e-9);
  assert.equal(result.scenarios[1].days, 2);
});

test('default scenarios still price when implied volatility is very low', () => {
  const { scenarios } = analyse({ option: { impliedVolatility: 0.02, expiration: '2027-07-09' } });
  assert.ok(scenarios.every(({ theoreticalValue }) => Number.isFinite(theoreticalValue)));
});

test('a last trade is used only when recent and consistent with the quote', () => {
  const lastOnly = { bid: null, ask: null, mid: null, last: 3 };
  const recent = analyse({ option: lastOnly });
  assert.deepEqual([recent.market.marketPrice, recent.market.priceMethod, recent.market.lastTradeStale], [3, 'last trade', false]);

  const overLongWeekend = analyse({ option: { ...lastOnly, quoteTimestamp: '2026-07-06T15:59:00' } });
  assert.equal(overLongWeekend.market.marketPrice, 3);

  const undated = analyse({ option: { ...lastOnly, quoteTimestamp: null } });
  assert.equal(undated.market.marketPrice, 3);
  assert.ok(undated.warnings.some((warning) => /unknown age/.test(warning)));

  const rejected = [
    { ...lastOnly, quoteTimestamp: '2026-07-05T15:59:00' },
    { ...lastOnly, quoteTimestamp: '2026-05-01T19:59:00.000Z' },
    { ...lastOnly, ask: 2 },
    { ...lastOnly, bid: 4 },
  ];
  for (const option of rejected) {
    const result = analyse({ option });
    assert.deepEqual([result.market.marketPrice, result.market.priceMethod, result.market.lastTradeStale], [null, 'unavailable', true]);
    assert.equal(result.mispricing.classification, 'Not available');
    assert.ok(result.warnings.some((warning) => /last trade/i.test(warning)));
  }
});

test('the current midpoint wins over a stale last trade', () => {
  const { market } = analyse({ option: { last: 9, quoteTimestamp: '2026-01-05T15:59:00' } });
  assert.deepEqual([market.marketPrice, market.priceMethod, market.lastTradeStale], [3, 'mid quote', false]);
});

test('a missing premium leaves payoff figures unavailable rather than zero', () => {
  for (const type of ['call', 'put']) {
    const result = analyse({ option: { type, bid: null, ask: null, mid: null, last: null } });
    assert.equal(result.market.marketPrice, null);
    assert.equal(result.market.lastTradeStale, false);
    assert.deepEqual([result.probability.breakEven, result.probability.maxProfit, result.probability.maxLoss], [null, null, null]);
    assert.ok(result.scenarios.every(({ potentialPnl }) => potentialPnl === null));
    assert.match(result.mispricing.reason, /market price/);
  }
  assert.equal(analyse({ option: { type: 'put' } }).probability.maxProfit, 97);
});

test('fair value uses realized volatility, not the contract implied volatility', () => {
  const low = analyse({ option: { impliedVolatility: 0.2 } });
  const high = analyse({ option: { impliedVolatility: 0.9 } });
  assert.equal(high.consensus.estimatedValue, low.consensus.estimatedValue);
  assert.equal(high.valuationVolatility.lookback, 90);
  assert.equal(high.valuationVolatility.value, high.historicalVolatility[90]);
  assert.equal(high.assumptions.volatility, 0.9);
  assert.ok(high.greeks.vega !== low.greeks.vega);
});

test('valuation volatility falls back to shorter lookbacks and honours a user assumption', () => {
  assert.equal(analyse({ prices: closes(70) }).valuationVolatility.lookback, 60);
  assert.equal(analyse({ prices: closes(25) }).valuationVolatility.lookback, 20);
  const user = analyse({ assumptions: { volatility: 0.5 } });
  assert.deepEqual(user.valuationVolatility, { value: 0.5, lookback: null, source: 'User scenario assumption' });
});

test('without price history no fair value or verdict is produced', () => {
  const result = analyse({ prices: [] });
  assert.equal(result.valuationVolatility.value, null);
  assert.ok(result.models.every(({ value }) => value === null));
  assert.deepEqual([result.consensus.estimatedValue, result.consensus.low, result.consensus.high, result.consensus.dispersion], [null, null, null, null]);
  assert.equal(result.mispricing.classification, 'Not available');
  assert.match(result.mispricing.reason, /volatility/);
  assert.ok(result.scenarios.every(({ theoreticalValue }) => Number.isFinite(theoreticalValue)));
});

test('a deep in-the-money American put is never valued below exercise value', () => {
  const option = { type: 'put', strike: 200, expiration: '2027-07-09', bid: 99.9, ask: 100.3, mid: 100.1 };
  const american = analyse({ option });
  assert.ok(american.models.find(({ id }) => id === BlackScholesModel.id).value < 100);
  assert.ok(american.consensus.estimatedValue >= 100);

  const european = analyse({ option: { ...option, exerciseStyle: 'european' } });
  assert.equal(european.consensus.estimatedValue, european.models.find(({ id }) => id === BlackScholesModel.id).value);
  assert.ok(european.consensus.high < 100);
});

test('only a known earnings date after expiry earns the event-risk points', () => {
  const withEarnings = (nextEarningsDate) => analyse({ fundamentals: { events: { nextEarningsDate, dividendYield: 0.01 } } });
  const after = withEarnings('2026-10-20');
  const before = withEarnings('2026-07-28');
  const unknown = withEarnings(null);
  assert.deepEqual([after, before, unknown].map(({ eventRiskStatus }) => eventRiskStatus), ['after-expiry', 'before-expiry', 'unknown']);
  assert.equal(after.confidence.score - unknown.confidence.score, config.confidence.eventRisk);
  assert.equal(before.confidence.score, unknown.confidence.score);
  assert.ok(before.warnings.some((warning) => /Earnings are scheduled/.test(warning)));
  assert.ok(unknown.confidence.caution.some((reason) => /earnings date is unknown/.test(reason)));
  assert.equal(withEarnings('2026-04-28').eventRiskStatus, 'unknown');
  assert.equal(analyse().eventRiskStatus, 'unknown');
});

test('confidence rewards volatility stability, not agreement between models', () => {
  assert.equal(Object.values(config.confidence).reduce((sum, weight) => sum + weight, 0), 100);
  const steady = analyse();
  const jumpy = analyse({ prices: [...closes(100, 0.1), ...closes(25, 0.9)] });
  assert.ok(steady.confidence.positive.some((reason) => /consistent across/.test(reason)));
  assert.ok(jumpy.confidence.score < steady.confidence.score);
  // 25 closes support only the 20-day lookback, so stability cannot be judged.
  assert.ok(analyse({ prices: closes(25) }).confidence.caution.some((reason) => /Too little price history/.test(reason)));
});

test('a crossed quote is flagged and rated Very Low', () => {
  const result = analyse({ option: { bid: 3.2, ask: 3, mid: null, last: 3.1 } });
  assert.equal(result.liquidity.classification, 'Very Low');
  assert.equal(result.liquidity.spreadPct, null);
  assert.ok(result.liquidity.warnings.some((warning) => /crossed/.test(warning)));
  assert.equal(result.market.marketPrice, null);
});

test('a zero bid is a valid but wide quote', () => {
  const result = analyzeLiquidity({ bid: 0, ask: 0.1, mid: 0.05, last: null, volume: 1000, openInterest: 5000 });
  assert.equal(result.spreadPct, 2);
  assert.equal(result.classification, 'Very Low');
  assert.ok(result.warnings.some((warning) => /wide/.test(warning)));
});

test('an unknown dividend yield is disclosed, and a known zero is not', () => {
  const warns = (result) => result.warnings.some((warning) => /dividend yield is unknown/.test(warning));
  assert.equal(warns(analyse()), true);
  assert.equal(warns(analyse({ fundamentals: { events: { dividendYield: 0 } } })), false);
});
