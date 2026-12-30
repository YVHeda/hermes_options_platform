import { config } from '../config.js';
import { priceForExerciseStyle } from '../valuation/exercise-style.js';

export function evaluateScenario(baseInput, marketPrice, scenario, exerciseStyle = 'american') {
  const contractDays = Math.max(0, baseInput.time * config.valuation.dayCountBasis);
  // A scenario never assumes more time than the contract has left.
  const days = Math.min(Math.max(0, scenario.days ?? contractDays), contractDays);
  const input = {
    ...baseInput,
    spot: baseInput.spot * (1 + scenario.spotChange),
    volatility: Math.max(0.001, baseInput.volatility + scenario.volatilityChange),
    time: days / config.valuation.dayCountBasis,
  };
  const theoreticalValue = priceForExerciseStyle(input, exerciseStyle);
  return { ...scenario, days, theoreticalValue, potentialPnl: marketPrice === null ? null : theoreticalValue - marketPrice, input };
}

export const defaultScenarios = [
  { id: 'bear', name: 'Bear', spotChange: -0.1, volatilityChange: 0.05 },
  { id: 'base', name: 'Base', spotChange: 0, volatilityChange: 0 },
  { id: 'bull', name: 'Bull', spotChange: 0.1, volatilityChange: -0.03 },
];
