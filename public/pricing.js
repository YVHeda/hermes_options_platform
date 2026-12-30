/** Browser copies of the server's pricing models, used by the table delta and the what-if sliders.
 *  test/browser-pricing.test.js checks that they agree with src/valuation/. */
function erf(x) {
  const t = 1 / (1 + 0.3275911 * x);
  return 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
}
const normalCdf = (x) => 0.5 * (1 + erf(Math.abs(x) / Math.sqrt(2)) * Math.sign(x));

export function payoff({ strike, type }, price) {
  return Math.max(type === 'call' ? price - strike : strike - price, 0);
}

export function blackScholes(input) {
  const { spot, strike, time, rate, volatility, dividendYield, type } = input;
  if (time <= 0 || volatility <= 0) return payoff(input, spot);
  const d1 = (Math.log(spot / strike) + (rate - dividendYield + 0.5 * volatility ** 2) * time) / (volatility * Math.sqrt(time));
  const d2 = d1 - volatility * Math.sqrt(time);
  const discountedSpot = spot * Math.exp(-dividendYield * time);
  const discountedStrike = strike * Math.exp(-rate * time);
  return type === 'call'
    ? discountedSpot * normalCdf(d1) - discountedStrike * normalCdf(d2)
    : discountedStrike * normalCdf(-d2) - discountedSpot * normalCdf(-d1);
}

/** Mirrors the server's CRR tree so the sliders agree with the scenario table for American contracts. */
export function americanTree(input, steps = 300) {
  const { spot, time, rate, volatility, dividendYield } = input;
  if (time <= 0 || volatility <= 0) return payoff(input, spot);
  const dt = time / steps;
  const up = Math.exp(volatility * Math.sqrt(dt));
  const down = 1 / up;
  const p = (Math.exp((rate - dividendYield) * dt) - down) / (up - down);
  const discount = Math.exp(-rate * dt);
  // The tree is undefined at near-zero volatility.
  if (!(p >= 0 && p <= 1)) return Math.max(blackScholes(input), payoff(input, spot));
  const values = Array.from({ length: steps + 1 }, (_, i) => payoff(input, spot * up ** (steps - 2 * i)));
  for (let level = steps - 1; level >= 0; level -= 1) {
    for (let i = 0; i <= level; i += 1) {
      values[i] = Math.max(discount * (p * values[i] + (1 - p) * values[i + 1]), payoff(input, spot * up ** (level - 2 * i)));
    }
  }
  return values[0];
}

/** Quick approximation for the chain table. The Greeks shown after selection come from the server. */
export function approximateDelta(option, spot, days) {
  if (!(option.impliedVolatility > 0) || !spot || !(days > 0)) return null;
  const time = days / 365;
  const v = option.impliedVolatility;
  const d1 = (Math.log(spot / option.strike) + (0.0425 + 0.5 * v * v) * time) / (v * Math.sqrt(time));
  return option.type === 'call' ? normalCdf(d1) : normalCdf(d1) - 1;
}
