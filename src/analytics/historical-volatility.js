export function realizedVolatility(prices, lookback, annualizationDays = 252) {
  if (!Array.isArray(prices) || prices.length < lookback + 1) return null;
  const selected = prices.slice(-(lookback + 1));
  const returns = [];
  for (let i = 1; i < selected.length; i += 1) {
    if (selected[i - 1] > 0 && selected[i] > 0) returns.push(Math.log(selected[i] / selected[i - 1]));
  }
  if (returns.length < 2) return null;
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance * annualizationDays);
}

export function volatilityProfile(prices, lookbacks) {
  return Object.fromEntries(lookbacks.map((lookback) => [lookback, realizedVolatility(prices, lookback)]));
}
