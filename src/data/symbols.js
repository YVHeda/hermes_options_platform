/**
 * Ticker normalization and per-provider symbol formats.
 * The rest of the app only sees the canonical form: index options as SPX, share classes as BRK.B.
 *
 * NOTE: the provider formats below follow each provider's public conventions but have not been
 * verified against the live endpoints.
 */

// Canonical index -> Yahoo symbol for daily history. Where an option index is a scaled version of a
// broader index (DJX, MRUT, XND, NQX) the parent is used: only its returns matter for volatility.
const INDEXES = {
  SPX: '^GSPC',
  XSP: '^XSP',
  NDX: '^NDX',
  XND: '^NDX',
  NQX: '^NDX',
  RUT: '^RUT',
  MRUT: '^RUT',
  VIX: '^VIX',
  DJX: '^DJI',
  OEX: '^OEX',
  XEO: '^OEX',
};

// Other spellings a user may type. Weekly roots are listed inside the parent index chain.
const ALIASES = { '^GSPC': 'SPX', SPXW: 'SPX', NDXP: 'NDX', RUTW: 'RUT', VIXW: 'VIX' };

// Cash-settled index option roots with European exercise. OEX is deliberately absent: it is American.
const EUROPEAN_ROOTS = new Set([
  'SPX', 'SPXW', 'XSP', 'XSPW', 'NDX', 'NDXP', 'XND', 'NQX', 'RUT', 'RUTW', 'MRUT', 'VIX', 'VIXW', 'DJX', 'DJXW', 'XEO',
]);

/** SPX, ^SPX and _SPX all become SPX. An index that is not in the table keeps a ^ marker. */
export function canonicalTicker(input) {
  const ticker = String(input || '').trim().toUpperCase();
  const marked = ticker.match(/^[\^_]([A-Z0-9.]+)$/);
  if (marked) {
    const [, symbol] = marked;
    const known = ALIASES[`^${symbol}`] || ALIASES[symbol] || symbol;
    return Object.hasOwn(INDEXES, known) ? known : `^${symbol}`;
  }
  if (Object.hasOwn(ALIASES, ticker)) return ALIASES[ticker];
  return ticker.replace(/^([A-Z]+)-([A-Z])$/, '$1.$2');
}

export function isIndex(ticker) { return ticker.startsWith('^') || Object.hasOwn(INDEXES, ticker); }

export function cboeSymbol(ticker) { return isIndex(ticker) ? `_${ticker.replace(/^\^/, '')}` : ticker; }

export function yahooSymbol(ticker) {
  if (Object.hasOwn(INDEXES, ticker)) return INDEXES[ticker];
  return ticker.replace(/^([A-Z]+)\.([A-Z])$/, '$1-$2');
}

export function nasdaqSymbol(ticker) { return ticker.replace(/^\^/, ''); }

export function exerciseStyleForRoot(root) { return EUROPEAN_ROOTS.has(root) ? 'european' : 'american'; }

/**
 * Corporate-action adjusted contracts use the ticker plus a trailing digit (ABC1) and do not deliver
 * the standard 100 shares, so they cannot be valued against the quoted spot.
 */
export function isAdjustedRoot(root, ticker) {
  const base = ticker.replace(/[^A-Z0-9]/g, '');
  return root.length === base.length + 1 && root.startsWith(base) && /\d$/.test(root);
}
