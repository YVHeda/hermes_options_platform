import { BlackScholesModel } from '../valuation/black-scholes.js';

export function evaluateScenario(baseInput, marketPrice, scenario) {
  const input = {
    ...baseInput,
    spot: baseInput.spot * (1 + scenario.spotChange),
    volatility: Math.max(0.001, baseInput.volatility + scenario.volatilityChange),
    time: Math.max(0, scenario.days / 365),
  };
  const theoreticalValue = BlackScholesModel.price(input);
  return { ...scenario, theoreticalValue, potentialPnl: marketPrice === null ? null : theoreticalValue - marketPrice, input };
}

export const defaultScenarios = [
  { id: 'bear', name: 'Bear', spotChange: -0.1, volatilityChange: 0.05, days: 30 },
  { id: 'base', name: 'Base', spotChange: 0, volatilityChange: 0, days: 30 },
  { id: 'bull', name: 'Bull', spotChange: 0.1, volatilityChange: -0.03, days: 30 },
];
