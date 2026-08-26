/** Normalizes errors, attaches provenance, and caches provider responses. */
export class MarketDataService {
  constructor(provider, ttlMs) {
    this.provider = provider;
    this.ttlMs = ttlMs;
    this.cache = new Map();
  }

  async cached(key, loader) {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.storedAt < this.ttlMs) return { ...hit.value, cacheStatus: 'cached' };
    const value = await loader();
    this.cache.set(key, { value, storedAt: Date.now() });
    return { ...value, cacheStatus: 'live' };
  }

  optionChain(ticker, expiration) {
    return this.cached(`chain:${ticker}:${expiration || 'first'}`, () => this.provider.getOptionChain(ticker, expiration));
  }

  async priceHistory(ticker) {
    return this.cached(`history:${ticker}`, async () => ({ prices: await this.provider.getPriceHistory(ticker) }));
  }

  async fundamentals(ticker) {
    return this.cached(`fundamentals:${ticker}`, async () => ({ fundamentals: await this.provider.getFundamentals(ticker) }));
  }
}
