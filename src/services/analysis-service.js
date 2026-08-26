import { config } from '../config.js';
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

const daysUntil = (date) => Math.max(0, Math.ceil((new Date(`${date}T16:00:00Z`) - Date.now()) / 86_400_000));

export function createAnalysis({ option, underlying, prices = [], fundamentals = null, assumptions = {}, scenarios = defaultScenarios }) {
  if (!isValidOption(option)) throw new Error('The selected contract is invalid.');
  if (!Number.isFinite(underlying?.price) || underlying.price <= 0) throw new Error('A valid underlying market price is required.');
  const daysToExpiration = daysUntil(option.expiration);
  const input = {
    spot: assumptions.spot ?? underlying.price,
    strike: option.strike,
    time: assumptions.days !== undefined ? Math.max(0, assumptions.days) / config.valuation.dayCountBasis : daysToExpiration / config.valuation.dayCountBasis,
    rate: assumptions.rate ?? config.valuation.defaultRiskFreeRate,
    dividendYield: assumptions.dividendYield ?? fundamentals?.events?.dividendYield ?? config.valuation.defaultDividendYield,
    volatility: assumptions.volatility ?? option.impliedVolatility,
    type: option.type,
  };
  if (!Number.isFinite(input.volatility) || input.volatility <= 0) throw new Error('No usable implied or assumed volatility is available for this contract.');
  const marketPrice = option.mid ?? option.last;
  const bsm = BlackScholesModel.price(input);
  const binomial = BinomialTreeModel.price({ ...input, american: true }, config.valuation.binomialSteps);
  const models = [
    { id: BlackScholesModel.id, name: BlackScholesModel.displayName, value: bsm, note: 'European-style model' },
    { id: BinomialTreeModel.id, name: BinomialTreeModel.displayName, value: binomial, note: 'American exercise permitted' },
  ];
  const consensus = buildConsensus(models);
  const liquidity = analyzeLiquidity(option);
  const historicalVolatility = volatilityProfile(prices, config.volatility.lookbacks);
  const eventDate = fundamentals?.events?.nextEarningsDate;
  const eventRisk = eventDate && new Date(eventDate) <= new Date(`${option.expiration}T23:59:59Z`)
    ? `Earnings are scheduled before this option expires (${eventDate}).`
    : null;
  const optionWithDte = { ...option, daysToExpiration };
  const confidence = calculateConfidence({ consensus, liquidity, option: optionWithDte, historicalVolatility, eventRisk });
  const mispricing = classifyMispricing(consensus.estimatedValue, marketPrice);
  const warnings = [
    'Theoretical values are model-dependent estimates, not predictions or trade recommendations.',
    'Implied volatility is not a forecast of realized volatility.',
    ...liquidity.warnings,
    ...(eventRisk ? [eventRisk] : []),
  ];
  return {
    option: optionWithDte,
    market: { underlyingPrice: underlying.price, marketPrice, priceMethod: option.mid !== null ? 'mid quote' : option.last !== null ? 'last trade' : 'unavailable' },
    assumptions: {
      ...input,
      sources: {
        spot: 'Live underlying quote', volatility: assumptions.volatility ? 'User scenario assumption' : 'Option-chain implied volatility',
        rate: assumptions.rate ? 'User assumption' : 'Central configuration default (update with a Treasury provider)',
        dividendYield: assumptions.dividendYield ? 'User assumption' : fundamentals?.events?.dividendYield ? 'Provider dividend yield' : 'Central configuration default',
      },
    },
    models,
    consensus,
    mispricing,
    greeks: BlackScholesModel.greeks(input),
    historicalVolatility,
    ivPremiumVs90Day: historicalVolatility[90] === null ? null : input.volatility - historicalVolatility[90],
    liquidity,
    probability: probabilityAndPayoff(input, marketPrice),
    scenarios: scenarios.map((scenario) => evaluateScenario(input, marketPrice, scenario)),
    confidence,
    eventRisk,
    warnings,
    generatedAt: new Date().toISOString(),
  };
}
