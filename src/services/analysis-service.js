import { config } from '../config.js';
import { calendarDaysToExpiration, daysToExpiration, newYorkDate } from '../domain/expiration.js';
import { isValidOption } from '../domain/models.js';
import { BlackScholesModel } from '../valuation/black-scholes.js';
import { BinomialTreeModel } from '../valuation/binomial-tree.js';
import { volatilityProfile } from '../analytics/historical-volatility.js';
import { analyzeLiquidity } from '../analytics/liquidity.js';
import { probabilityAndPayoff } from '../analytics/probability.js';
import { defaultScenarios, evaluateScenario } from '../analytics/scenarios.js';
import { buildConsensus } from '../decision/consensus.js';
import { classifyMispricing } from '../decision/mispricing.js';
import { calculateConfidence } from '../decision/confidence.js';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}/;

/** Calendar days since the last trade, or null when the provider gave no usable time. */
function lastTradeAgeDays(timestamp, now) {
  const text = String(timestamp ?? '');
  const parsed = Date.parse(text);
  if (!isoDatePattern.test(text) || Number.isNaN(parsed)) return null;
  // Provider times without an offset are already New York wall-clock times.
  const hasOffset = /(Z|[+-]\d{2}:?\d{2})$/i.test(text.slice(10));
  const tradeDate = hasOffset ? newYorkDate(parsed) : text.slice(0, 10);
  return (Date.parse(newYorkDate(now)) - Date.parse(tradeDate)) / 86_400_000;
}

/** Uses the midpoint, or a last trade only when it is recent and consistent with the current quote. */
function resolveMarketPrice(option, now) {
  const { bid, ask, mid, last } = option;
  const crossed = Number.isFinite(bid) && Number.isFinite(ask) && ask < bid;
  if (Number.isFinite(mid) && mid > 0 && !crossed) return { marketPrice: mid, priceMethod: 'mid quote', lastTradeStale: false, warnings: [] };
  const unavailable = { marketPrice: null, priceMethod: 'unavailable', lastTradeStale: false };
  if (!Number.isFinite(last) || last <= 0) return { ...unavailable, warnings: ['No usable market price is available for this contract.'] };
  if ((Number.isFinite(ask) && last > ask) || (Number.isFinite(bid) && last < bid)) {
    return { ...unavailable, lastTradeStale: true, warnings: ['The last trade conflicts with the current quote, so it was not used as a market price.'] };
  }
  const age = lastTradeAgeDays(option.quoteTimestamp, now);
  if (age > config.marketPrice.maxLastTradeAgeDays) {
    return { ...unavailable, lastTradeStale: true, warnings: [`The last trade is ${age} days old, so it was not used as a market price.`] };
  }
  return {
    marketPrice: last, priceMethod: 'last trade', lastTradeStale: false,
    warnings: age === null ? ['The market price is a last trade of unknown age and may be out of date.'] : [],
  };
}

/** Fair value needs a volatility that was not backed out of the option price being judged. */
function resolveValuationVolatility(userVolatility, historicalVolatility) {
  if (userVolatility !== undefined && userVolatility !== null) return { value: userVolatility, lookback: null, source: 'User scenario assumption' };
  const lookback = [...config.volatility.lookbacks].sort((a, b) => b - a).find((days) => historicalVolatility[days] > 0);
  return lookback === undefined
    ? { value: null, lookback: null, source: 'Unavailable: not enough price history' }
    : { value: historicalVolatility[lookback], lookback, source: `${lookback}-day realized volatility` };
}

function earningsStatus(nextEarningsDate, expiration, now) {
  const text = String(nextEarningsDate ?? '');
  const date = text.slice(0, 10);
  // A date already in the past says nothing about the next report.
  if (!isoDatePattern.test(text) || date < newYorkDate(now)) return 'unknown';
  return date <= expiration ? 'before-expiry' : 'after-expiry';
}

export function createAnalysis({ option, underlying, prices = [], fundamentals = null, assumptions = {}, scenarios = defaultScenarios, now = Date.now() }) {
  if (!isValidOption(option)) throw new Error('The selected contract is invalid.');
  if (!Number.isFinite(underlying?.price) || underlying.price <= 0) throw new Error('A valid underlying market price is required.');
  const timeToExpirationDays = daysToExpiration(option.expiration, now);
  const exerciseStyle = option.exerciseStyle === 'european' ? 'european' : 'american';
  const dividendYield = assumptions.dividendYield ?? fundamentals?.events?.dividendYield ?? null;
  const input = {
    spot: assumptions.spot ?? underlying.price,
    strike: option.strike,
    time: assumptions.days !== undefined ? Math.max(0, assumptions.days) / config.valuation.dayCountBasis : timeToExpirationDays / config.valuation.dayCountBasis,
    rate: assumptions.rate ?? config.valuation.defaultRiskFreeRate,
    dividendYield: dividendYield ?? config.valuation.defaultDividendYield,
    volatility: assumptions.volatility ?? option.impliedVolatility,
    type: option.type,
  };
  if (!Number.isFinite(input.volatility) || input.volatility <= 0) throw new Error('No usable implied or assumed volatility is available for this contract.');
  const { marketPrice, priceMethod, lastTradeStale, warnings: priceWarnings } = resolveMarketPrice(option, now);
  const historicalVolatility = volatilityProfile(prices, config.volatility.lookbacks);
  const valuationVolatility = resolveValuationVolatility(assumptions.volatility, historicalVolatility);
  const american = exerciseStyle === 'american';
  const valuationInput = { ...input, volatility: valuationVolatility.value };
  const canValue = valuationVolatility.value !== null;
  const bsm = canValue ? BlackScholesModel.price(valuationInput) : null;
  const binomial = canValue ? BinomialTreeModel.price({ ...valuationInput, american }, config.valuation.binomialSteps) : null;
  const models = [
    { id: BlackScholesModel.id, name: BlackScholesModel.displayName, value: bsm, note: 'European-style model' },
    { id: BinomialTreeModel.id, name: BinomialTreeModel.displayName, value: binomial, note: american ? 'American exercise permitted' : 'European exercise, matching this contract' },
  ];
  const consensus = buildConsensus(models, exerciseStyle);
  const liquidity = analyzeLiquidity(option);
  const eventDate = fundamentals?.events?.nextEarningsDate;
  const eventRiskStatus = earningsStatus(eventDate, option.expiration, now);
  const eventRisk = eventRiskStatus === 'before-expiry'
    ? `Earnings are scheduled before this option expires (${eventDate}).`
    : null;
  const optionWithDte = { ...option, daysToExpiration: calendarDaysToExpiration(option.expiration, now), timeToExpirationDays };
  const confidence = calculateConfidence({ liquidity, option: optionWithDte, historicalVolatility, eventRisk, eventRiskStatus });
  const mispricing = classifyMispricing(consensus.estimatedValue, marketPrice);
  const warnings = [
    'Theoretical values are model-dependent estimates, not predictions or trade recommendations.',
    'Implied volatility is not a forecast of realized volatility.',
    ...priceWarnings,
    ...liquidity.warnings,
    ...(canValue ? [] : ['Not enough price history is available for a realized-volatility estimate, so fair value was not calculated.']),
    ...(dividendYield === null ? [`The dividend yield is unknown; ${config.valuation.defaultDividendYield * 100}% was assumed.`] : []),
    ...(eventRisk ? [eventRisk] : []),
  ];
  return {
    option: optionWithDte,
    market: { underlyingPrice: underlying.price, marketPrice, priceMethod, lastTradeStale },
    assumptions: {
      ...input,
      sources: {
        spot: 'Delayed underlying quote', volatility: assumptions.volatility ? 'User scenario assumption' : 'Option-chain implied volatility',
        rate: assumptions.rate ? 'User assumption' : 'Central configuration default (update with a Treasury provider)',
        dividendYield: Number.isFinite(assumptions.dividendYield) ? 'User assumption' : dividendYield !== null ? 'Provider dividend yield' : 'Central configuration default',
      },
    },
    valuationVolatility,
    models,
    consensus,
    mispricing,
    greeks: BlackScholesModel.greeks(input),
    historicalVolatility,
    ivPremiumVs90Day: historicalVolatility[90] === null ? null : input.volatility - historicalVolatility[90],
    liquidity,
    probability: probabilityAndPayoff(input, marketPrice),
    scenarios: scenarios.map((scenario) => evaluateScenario(input, marketPrice, scenario, exerciseStyle)),
    confidence,
    eventRisk,
    eventRiskStatus,
    warnings,
    generatedAt: new Date(now).toISOString(),
  };
}
