import { MarketDataProvider } from './provider.js';
import { normalizeFundamentals, normalizeOption } from '../normalization.js';

const BASE = 'https://query2.finance.yahoo.com';

async function fetchJson(url) {
  const response = await fetch(url, { headers: { 'User-Agent': 'OptionsResearchPlatform/0.1' } });
  if (!response.ok) throw new Error(`Yahoo Finance returned ${response.status}`);
  return response.json();
}

/** A live, unauthenticated provider. It can be swapped without touching valuation code. */
export class YahooFinanceProvider extends MarketDataProvider {
  constructor() { super('Yahoo Finance (unofficial endpoint)'); }

  async getOptionChain(ticker, expirationEpoch) {
    const date = expirationEpoch ? `?date=${encodeURIComponent(expirationEpoch)}` : '';
    const json = await fetchJson(`${BASE}/v7/finance/options/${encodeURIComponent(ticker)}${date}`);
    const result = json.optionChain?.result?.[0];
    if (!result?.options?.[0]) throw new Error('No listed option contracts were returned for this symbol.');
    const chain = result.options[0];
    const expiration = chain.expirationDate;
    const asTyped = (items, type) => items.map((raw) => ({ ...normalizeOption({ ...raw, expiration }, ticker), type }));
    return {
      source: this.name,
      fetchedAt: new Date().toISOString(),
      underlying: {
        ticker,
        price: result.quote?.regularMarketPrice ?? null,
        previousClose: result.quote?.regularMarketPreviousClose ?? null,
        currency: result.quote?.currency || 'USD',
      },
      expirations: (result.expirationDates || []).map((epoch) => ({ epoch, date: new Date(epoch * 1000).toISOString().slice(0, 10) })),
      options: [...asTyped(chain.calls || [], 'call'), ...asTyped(chain.puts || [], 'put')],
    };
  }

  async getPriceHistory(ticker) {
    const json = await fetchJson(`${BASE}/v8/finance/chart/${encodeURIComponent(ticker)}?range=1y&interval=1d&events=history`);
    const result = json.chart?.result?.[0];
    const closes = result?.indicators?.quote?.[0]?.close || [];
    return closes.filter(Number.isFinite);
  }

  async getFundamentals(ticker) {
    const modules = 'price,summaryDetail,defaultKeyStatistics,financialData,calendarEvents';
    const json = await fetchJson(`${BASE}/v10/finance/quoteSummary/${encodeURIComponent(ticker)}?modules=${modules}`);
    const result = json.quoteSummary?.result?.[0];
    if (!result) throw new Error('Fundamental data was not returned for this symbol.');
    return normalizeFundamentals(result);
  }
}
