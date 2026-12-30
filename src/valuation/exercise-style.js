import { config } from '../config.js';
import { BinomialTreeModel } from './binomial-tree.js';
import { BlackScholesModel } from './black-scholes.js';

/** Black-Scholes is exact for European exercise; American exercise needs the tree. */
export const modelForExerciseStyle = (exerciseStyle) => (exerciseStyle === 'european' ? BlackScholesModel : BinomialTreeModel);

export function priceForExerciseStyle(input, exerciseStyle) {
  return modelForExerciseStyle(exerciseStyle).price(input, config.valuation.binomialSteps);
}
