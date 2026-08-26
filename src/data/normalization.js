const number = (value) => Number.isFinite(value) ? value : null;
const unixToDate = (epoch) => new Date(epoch * 1000).toISOString().slice(0, 10);

export function normalizeOption(raw, ticker) {
  const bid = number(raw.bid);
  const ask = number(raw.ask);
  const last = number(raw.lastPrice);
  return {
    contractSymbol: raw.contractSymbol || null,
    ticker,
    type: raw.contractSymbol?.includes('P') ? 'put' : raw.inTheMoney !== undefined && raw.strike ? 'call' : 'call',
    // Yahoo returns calls and puts separately, so the provider overwrites type.
    strike: number(raw.strike),
    expiration: raw.expiration ? unixToDate(raw.expiration) : null,
    bid,
    ask,
    mid: bid !== null && ask !== null && ask >= bid ? (bid + ask) / 2 : null,
    last,
    volume: number(raw.volume),
    openInterest: number(raw.openInterest),
    impliedVolatility: number(raw.impliedVolatility),
    inTheMoney: Boolean(raw.inTheMoney),
    quoteTimestamp: raw.lastTradeDate ? new Date(raw.lastTradeDate * 1000).toISOString() : null,
    currency: raw.currency || 'USD',
  };
}

export function normalizeFundamentals(result) {
  const pick = (path) => path?.raw ?? path ?? null;
  const price = result.price || {};
  const summary = result.summaryDetail || {};
  const stats = result.defaultKeyStatistics || {};
  const financial = result.financialData || {};
  const calendar = result.calendarEvents || {};
  return {
    companyName: pick(price.longName) || pick(price.shortName) || null,
    currency: pick(price.currency) || 'USD',
    valuation: {
      marketCap: pick(price.marketCap), pe: pick(summary.trailingPE), forwardPe: pick(summary.forwardPE),
      priceToSales: pick(stats.priceToSalesTrailing12Months), evToEbitda: pick(stats.enterpriseToEbitda),
      fcfYield: financial.freeCashflow?.raw && price.marketCap?.raw ? financial.freeCashflow.raw / price.marketCap.raw : null,
    },
    financialPosition: {
      cash: pick(financial.totalCash), debt: pick(financial.totalDebt), currentRatio: pick(financial.currentRatio),
      freeCashflow: pick(financial.freeCashflow),
    },
    profitability: {
      grossMargin: pick(financial.grossMargins), operatingMargin: pick(financial.operatingMargins),
      roe: pick(financial.returnOnEquity), roic: pick(financial.returnOnAssets),
    },
    events: {
      nextEarningsDate: calendar.earnings?.earningsDate?.[0]?.fmt || null,
      exDividendDate: summary.exDividendDate?.fmt || null,
      dividendYield: pick(summary.dividendYield),
    },
  };
}
