import { normalCdf } from './math.js';

export const BlackScholesModel = {
  id: 'black-scholes-merton',
  displayName: 'Black–Scholes–Merton',
  style: 'European',
  price(input) {
    const { spot, strike, time, rate, volatility, dividendYield = 0, type } = input;
    const intrinsic = type === 'call' ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
    if (time <= 0 || volatility <= 0) return intrinsic;
    const sigmaSqrtT = volatility * Math.sqrt(time);
    const d1 = (Math.log(spot / strike) + (rate - dividendYield + 0.5 * volatility ** 2) * time) / sigmaSqrtT;
    const d2 = d1 - sigmaSqrtT;
    return type === 'call'
      ? spot * Math.exp(-dividendYield * time) * normalCdf(d1) - strike * Math.exp(-rate * time) * normalCdf(d2)
      : strike * Math.exp(-rate * time) * normalCdf(-d2) - spot * Math.exp(-dividendYield * time) * normalCdf(-d1);
  },
  greeks(input) {
    const { spot, strike, time, rate, volatility, dividendYield = 0, type } = input;
    if (time <= 0 || volatility <= 0 || spot <= 0 || strike <= 0) return { delta: null, gamma: null, theta: null, vega: null, rho: null };
    const sqrtT = Math.sqrt(time);
    const d1 = (Math.log(spot / strike) + (rate - dividendYield + 0.5 * volatility ** 2) * time) / (volatility * sqrtT);
    const d2 = d1 - volatility * sqrtT;
    const pdf = Math.exp(-0.5 * d1 ** 2) / Math.sqrt(2 * Math.PI);
    const discountQ = Math.exp(-dividendYield * time);
    const discountR = Math.exp(-rate * time);
    const gamma = discountQ * pdf / (spot * volatility * sqrtT);
    const vega = spot * discountQ * pdf * sqrtT / 100;
    const isCall = type === 'call';
    const delta = isCall ? discountQ * normalCdf(d1) : discountQ * (normalCdf(d1) - 1);
    const thetaAnnual = isCall
      ? -(spot * discountQ * pdf * volatility) / (2 * sqrtT) - rate * strike * discountR * normalCdf(d2) + dividendYield * spot * discountQ * normalCdf(d1)
      : -(spot * discountQ * pdf * volatility) / (2 * sqrtT) + rate * strike * discountR * normalCdf(-d2) - dividendYield * spot * discountQ * normalCdf(-d1);
    const rho = (isCall ? strike * time * discountR * normalCdf(d2) : -strike * time * discountR * normalCdf(-d2)) / 100;
    return { delta, gamma, theta: thetaAnnual / 365, vega, rho };
  },
};
