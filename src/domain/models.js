/**
 * Domain entities are plain data objects. Provider-specific response shapes must
 * be normalized before entering the rest of the application.
 */
export const optionKey = (option) =>
  `${option.symbol || option.ticker}:${option.expiration}:${option.type}:${option.strike}`;

export function isValidOption(option) {
  return Boolean(
    option &&
      ['call', 'put'].includes(option.type) &&
      Number.isFinite(option.strike) && option.strike > 0 &&
      option.expiration,
  );
}

export function round(value, decimals = 4) {
  return Number.isFinite(value) ? Number(value.toFixed(decimals)) : null;
}
