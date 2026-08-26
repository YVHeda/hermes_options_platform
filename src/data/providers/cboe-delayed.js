import { MarketDataProvider } from './provider.js';

const CBOE_URL = 'https://cdn.cboe.com/api/global/delayed_quotes/options';
const YAHOO_CHART_URL = 'https://query2.finance.yahoo.com/v8/finance/chart';
const NASDAQ_URL = 'https://api.nasdaq.com/api/quote';
const headers = { 'User-Agent': 'Mozilla/5.0 (Options Research Platform)', Accept: 'application/json, text/plain, */*' };

async function fetchJson(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`Data provider returned ${response.status}`);
  return response.json();
}

function positiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function nonNegativeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parseHumanNumber(value) {
  if (typeof value !== 'string') return null;
  const parsed = Number(value.replace(/[$,%]/g, '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function expirationFromContract(contract) {
  const match = String(contract || '').match(/(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
  if (!match) return null;
  const [, yy, mm, dd, type, strike] = match;
  return { date: `20${yy}-${mm}-${dd}`, type: type === 'C' ? 'call' : 'put', strike: Number(strike) / 1000 };
}

function epoch(date) { return Math.floor(new Date(`${date}T16:00:00Z`).getTime() / 1000); }

function normalizeContract(raw, ticker) {
  const parsed = expirationFromContract(raw.option);
  if (!parsed) return null;
  const bid = positiveNumber(raw.bid);
  const ask = positiveNumber(raw.ask);
  const last = positiveNumber(raw.last_trade_price);
  return {
    contractSymbol: raw.option,
    ticker,
    type: parsed.type,
    strike: parsed.strike,
    expiration: parsed.date,
    bid,
    ask,
    mid: bid !== null && ask !== null && ask >= bid ? (bid + ask) / 2 : null,
    last,
    volume: nonNegativeNumber(raw.volume),
    openInterest: nonNegativeNumber(raw.open_interest),
    impliedVolatility: positiveNumber(raw.iv),
    inTheMoney: null,
    quoteTimestamp: raw.last_trade_time || null,
    currency: 'USD',
    providerGreeks: {
      delta: nonNegativeNumber(Math.abs(raw.delta)) === null ? null : Number(raw.delta),
      gamma: nonNegativeNumber(raw.gamma), vega: nonNegativeNumber(raw.vega), theta: raw.theta ?? null, rho: raw.rho ?? null,
    },
  };
}

/**
 * Cboe's delayed public feed provides option quotes/IV/OI without a client key.
 * Yahoo daily history and Nasdaq summary fields are used only as secondary sources.
 */
export class CboeDelayedProvider extends MarketDataProvider {
  constructor() { super('Cboe delayed options quotes'); }

  async getOptionChain(ticker, expirationEpoch) {
    const json = await fetchJson(`${CBOE_URL}/${encodeURIComponent(ticker)}.json`);
    const rawData = json.data;
    if (!rawData?.options?.length) throw new Error('No listed option contracts were returned for this symbol.');
    const all = rawData.options.map((contract) => normalizeContract(contract, ticker)).filter(Boolean);
    const requestedDate = expirationEpoch ? new Date(Number(expirationEpoch) * 1000).toISOString().slice(0, 10) : null;
    const options = requestedDate ? all.filter((contract) => contract.expiration === requestedDate) : all.filter((contract) => contract.expiration === all[0]?.expiration);
    if (!options.length) throw new Error('The requested expiration has no returned Cboe contracts.');
    const expirations = [...new Set(all.map((contract) => contract.expiration))].sort().map((date) => ({ date, epoch: epoch(date) }));
    return {
      source: this.name,
      fetchedAt: new Date().toISOString(),
      sourceTimestamp: json.timestamp || null,
      underlying: { ticker, price: positiveNumber(rawData.current_price), previousClose: positiveNumber(rawData.prev_day_close), currency: 'USD' },
      expirations,
      options,
    };
  }

  async getPriceHistory(ticker) {
    const json = await fetchJson(`${YAHOO_CHART_URL}/${encodeURIComponent(ticker)}?range=1y&interval=1d`);
    const closes = json.chart?.result?.[0]?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(closes)) throw new Error('Daily close history was not returned.');
    return closes.filter((value) => Number.isFinite(value) && value > 0);
  }

  async getFundamentals(ticker) {
    const [summaryJson, infoJson] = await Promise.all([
      fetchJson(`${NASDAQ_URL}/${encodeURIComponent(ticker)}/summary?assetclass=stocks`),
      fetchJson(`${NASDAQ_URL}/${encodeURIComponent(ticker)}/info?assetclass=stocks`),
    ]);
    const summary = summaryJson.data?.summaryData || {};
    const info = infoJson.data || {};
    if (!info.companyName && !summary.MarketCap) throw new Error('Basic Nasdaq summary data was not returned.');
    return {
      companyName: info.companyName || null,
      currency: 'USD',
      valuation: {
        marketCap: parseHumanNumber(summary.MarketCap?.value), pe: null, forwardPe: null, priceToSales: null, evToEbitda: null, fcfYield: null,
      },
      financialPosition: { cash: null, debt: null, currentRatio: null, freeCashflow: null },
      profitability: { grossMargin: null, operatingMargin: null, roe: null, roic: null },
      events: {
        nextEarningsDate: null,
        exDividendDate: summary.ExDividendDate?.value || null,
        dividendYield: parseHumanNumber(summary.Yield?.value) / 100 || null,
      },
    };
  }
}
