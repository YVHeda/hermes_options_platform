import { MarketDataProvider } from './provider.js';
import { expirationInstant } from '../../domain/expiration.js';
import { canonicalTicker, cboeSymbol, exerciseStyleForRoot, isAdjustedRoot, isIndex, nasdaqSymbol, yahooSymbol } from '../symbols.js';

const CBOE_URL = 'https://cdn.cboe.com/api/global/delayed_quotes/options';
const YAHOO_CHART_URL = 'https://query2.finance.yahoo.com/v8/finance/chart';
const NASDAQ_URL = 'https://api.nasdaq.com/api/quote';
const headers = { 'User-Agent': 'Mozilla/5.0 (Options Research Platform)', Accept: 'application/json, text/plain, */*' };

const FETCH_TIMEOUT_MS = 10_000;

async function fetchJson(url) {
  const { hostname } = new URL(url);
  let response;
  try {
    // The signal also covers reading the body, so json() stays inside the try.
    response = await fetch(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response.ok) return await response.json();
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new Error(`Data provider ${hostname} did not respond within ${FETCH_TIMEOUT_MS / 1000} seconds.`, { cause: error });
    if (error instanceof SyntaxError) throw new Error(`Data provider ${hostname} returned a response that is not JSON.`, { cause: error });
    throw new Error(`Data provider ${hostname} could not be reached.`, { cause: error });
  }
  const httpError = new Error(`Data provider returned ${response.status}`);
  httpError.httpStatus = response.status;
  throw httpError;
}

function positiveNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function nonNegativeNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/** Zero is a real bid (nobody is bidding); a missing bid is not. */
function bidPrice(value) {
  return value === null || value === undefined || value === '' ? null : nonNegativeNumber(value);
}

function parseHumanNumber(value) {
  if (typeof value !== 'string') return null;
  const parsed = Number(value.replace(/[$,%]/g, '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : null;
}

/** First usable text among the named summary fields; accepts { value } objects or bare values. */
function fieldText(summary, ...names) {
  for (const name of names) {
    const field = summary[name];
    const text = String((field && typeof field === 'object' ? field.value : field) ?? '').trim();
    if (text && !/^(n\/?a|-+)$/i.test(text)) return text;
  }
  return null;
}

function expirationFromContract(contract) {
  const match = String(contract || '').match(/^(.*?)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
  if (!match) return null;
  const [, root, yy, mm, dd, type, strike] = match;
  const date = `20${yy}-${mm}-${dd}`;
  // Skip a symbol with an impossible date instead of failing the whole chain on it.
  const parsedDate = new Date(date);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return null;
  return { root: root.trim(), date, type: type === 'C' ? 'call' : 'put', strike: Number(strike) / 1000 };
}

// UTC marker that identifies the expiration date. The actual expiry moment is expiresAt.
function epoch(date) { return Math.floor(new Date(`${date}T16:00:00Z`).getTime() / 1000); }

function normalizeContract(raw, parsed, ticker) {
  const bid = bidPrice(raw.bid);
  const ask = positiveNumber(raw.ask);
  const last = positiveNumber(raw.last_trade_price);
  return {
    contractSymbol: raw.option,
    ticker,
    type: parsed.type,
    strike: parsed.strike,
    expiration: parsed.date,
    expiresAt: expirationInstant(parsed.date).toISOString(),
    exerciseStyle: exerciseStyleForRoot(parsed.root),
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

  async getOptionChain(requestedTicker, expirationEpoch) {
    const ticker = canonicalTicker(requestedTicker);
    const json = await fetchJson(`${CBOE_URL}/${encodeURIComponent(cboeSymbol(ticker))}.json`);
    const rawData = json.data;
    if (!rawData?.options?.length) throw new Error('No listed option contracts were returned for this symbol.');
    const parsed = rawData.options.map((raw) => ({ raw, contract: expirationFromContract(raw.option) })).filter(({ contract }) => contract);
    const standard = parsed.filter(({ contract }) => !isAdjustedRoot(contract.root, ticker));
    if (!standard.length) throw new Error('No standard option contracts were returned for this symbol.');
    const expirations = [...new Set(standard.map(({ contract }) => contract.date))].sort()
      .map((date) => ({ date, epoch: epoch(date), expiresAt: expirationInstant(date).toISOString() }));
    const requestedDate = expirationEpoch ? new Date(Number(expirationEpoch) * 1000).toISOString().slice(0, 10) : null;
    const selected = requestedDate
      ? expirations.find((item) => item.date === requestedDate)
      : expirations.find((item) => Date.parse(item.expiresAt) > Date.now()) || expirations[0];
    if (!selected) throw new Error('The requested expiration has no returned Cboe contracts.');
    const options = standard.filter(({ contract }) => contract.date === selected.date).map(({ raw, contract }) => normalizeContract(raw, contract, ticker));
    return {
      source: this.name,
      fetchedAt: new Date().toISOString(),
      sourceTimestamp: json.timestamp || null,
      delayed: true,
      excludedAdjustedContracts: parsed.length - standard.length,
      underlying: { ticker, price: positiveNumber(rawData.current_price), previousClose: positiveNumber(rawData.prev_day_close), currency: 'USD' },
      expirations,
      selectedEpoch: selected.epoch,
      options,
    };
  }

  async getPriceHistory(ticker) {
    const json = await fetchJson(`${YAHOO_CHART_URL}/${encodeURIComponent(yahooSymbol(canonicalTicker(ticker)))}?range=1y&interval=1d`);
    const closes = json.chart?.result?.[0]?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(closes)) throw new Error('Daily close history was not returned.');
    return closes.filter((value) => Number.isFinite(value) && value > 0);
  }

  /**
   * Nasdaq needs the asset class up front. ETFs come back empty (or as an HTTP error) under "stocks",
   * so retry them as "etf". The retry, the "index" class and the ETF field names are unverified live.
   */
  async getFundamentals(requestedTicker) {
    const ticker = canonicalTicker(requestedTicker);
    let partial = null;
    let httpError = null;
    for (const assetClass of isIndex(ticker) ? ['index'] : ['stocks', 'etf']) {
      const base = `${NASDAQ_URL}/${encodeURIComponent(nasdaqSymbol(ticker))}`;
      const results = await Promise.allSettled(['summary', 'info'].map((part) => fetchJson(`${base}/${part}?assetclass=${assetClass}`)));
      const failures = results.filter((item) => item.status === 'rejected').map((item) => item.reason);
      // A timeout or network failure says nothing about the asset class, so do not retry it.
      const unreachable = failures.find((error) => !error.httpStatus);
      if (unreachable) {
        if (partial) break;
        throw unreachable;
      }
      httpError ||= failures[0] || null;
      const [summary, info] = [results[0].value?.data?.summaryData || {}, results[1].value?.data || {}];
      const hasSummary = Object.keys(summary).length > 0;
      if (info.companyName && hasSummary) return this.toFundamentals(summary, info);
      if (!partial && (info.companyName || fieldText(summary, 'MarketCap'))) partial = { summary, info };
    }
    if (partial) return this.toFundamentals(partial.summary, partial.info);
    throw httpError || new Error('Basic Nasdaq summary data was not returned.');
  }

  toFundamentals(summary, info) {
    return {
      companyName: info.companyName || null,
      currency: 'USD',
      valuation: {
        marketCap: parseHumanNumber(fieldText(summary, 'MarketCap')), pe: null, forwardPe: null, priceToSales: null, evToEbitda: null, fcfYield: null,
      },
      financialPosition: { cash: null, debt: null, currentRatio: null, freeCashflow: null },
      profitability: { grossMargin: null, operatingMargin: null, roe: null, roic: null },
      events: {
        // None of these sources publishes a verified earnings date. null means unknown, not "no earnings".
        nextEarningsDate: null,
        exDividendDate: fieldText(summary, 'ExDividendDate', 'ExDivDate'),
        dividendYield: parseHumanNumber(fieldText(summary, 'Yield', 'DividendYield')) / 100 || null,
      },
    };
  }
}
