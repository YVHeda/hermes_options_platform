/** Provider contract. Add a provider by implementing these methods. */
export class MarketDataProvider {
  constructor(name) { this.name = name; }
  async getOptionChain(_ticker, _expirationEpoch) { throw new Error('Not implemented'); }
  async getPriceHistory(_ticker) { throw new Error('Not implemented'); }
  async getFundamentals(_ticker) { throw new Error('Not implemented'); }
}
