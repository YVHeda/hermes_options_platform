/** Cox-Ross-Rubinstein tree; supports American exercise by default. */
export const BinomialTreeModel = {
  id: 'crr-binomial',
  displayName: 'Binomial tree (CRR)',
  style: 'American exercise supported',
  price(input, steps = 300) {
    const { spot, strike, time, rate, volatility, dividendYield = 0, type, american = true } = input;
    const intrinsic = type === 'call' ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
    if (time <= 0 || volatility <= 0) return intrinsic;
    // Very low volatility needs finer steps to keep the risk-neutral probability within 0 and 1.
    const minimumSteps = Math.min(2000, Math.ceil(1.1 * ((rate - dividendYield) / volatility) ** 2 * time));
    const n = Math.max(5, Math.floor(steps), minimumSteps);
    const dt = time / n;
    const up = Math.exp(volatility * Math.sqrt(dt));
    const down = 1 / up;
    const growth = Math.exp((rate - dividendYield) * dt);
    const probability = (growth - down) / (up - down);
    if (probability < 0 || probability > 1) {
      // Volatility is negligible next to the drift: price the certain path, at every exercise date if American.
      const payoffAt = (t) => {
        const forwardGain = spot * Math.exp(-dividendYield * t) - strike * Math.exp(-rate * t);
        return Math.max(type === 'call' ? forwardGain : -forwardGain, 0);
      };
      return american ? Math.max(...Array.from({ length: n + 1 }, (_, i) => payoffAt(i * dt))) : payoffAt(time);
    }
    const discount = Math.exp(-rate * dt);
    let values = Array.from({ length: n + 1 }, (_, i) => {
      const terminalSpot = spot * up ** (n - i) * down ** i;
      return type === 'call' ? Math.max(terminalSpot - strike, 0) : Math.max(strike - terminalSpot, 0);
    });
    for (let level = n - 1; level >= 0; level -= 1) {
      values = Array.from({ length: level + 1 }, (_, i) => {
        const continuation = discount * (probability * values[i] + (1 - probability) * values[i + 1]);
        if (!american) return continuation;
        const nodeSpot = spot * up ** (level - i) * down ** i;
        const exercise = type === 'call' ? Math.max(nodeSpot - strike, 0) : Math.max(strike - nodeSpot, 0);
        return Math.max(continuation, exercise);
      });
    }
    return values[0];
  },
};
