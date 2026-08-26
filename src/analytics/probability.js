import { normalCdf } from '../valuation/math.js';

export function probabilityAndPayoff(input, marketPrice) {
  const { spot, strike, time, rate, volatility, dividendYield = 0, type } = input;
  const d2 = time > 0 && volatility > 0 ? (Math.log(spot / strike) + (rate - dividendYield - 0.5 * volatility ** 2) * time) / (volatility * Math.sqrt(time)) : null;
  const probabilityItm = d2 === null ? null : type === 'call' ? normalCdf(d2) : normalCdf(-d2);
  const premium = marketPrice ?? 0;
  const breakEven = type === 'call' ? strike + premium : strike - premium;
  const expectedMove = spot * volatility * Math.sqrt(Math.max(time, 0));
  return {
    probabilityItm, breakEven, expectedMove, distanceToStrike: (strike - spot) / spot,
    maxProfit: type === 'call' ? null : Math.max(strike - premium, 0),
    maxLoss: premium,
  };
}
