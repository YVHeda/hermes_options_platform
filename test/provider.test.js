import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { CboeDelayedProvider } from '../src/data/providers/cboe-delayed.js';
import { canonicalTicker } from '../src/data/symbols.js';

const realFetch = globalThis.fetch;
const realTimeout = AbortSignal.timeout;
afterEach(() => { globalThis.fetch = realFetch; AbortSignal.timeout = realTimeout; });

const provider = new CboeDelayedProvider();
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

/** Installs a fetch stub and returns the list of requested URLs. */
function stubFetch(handler) {
  const urls = [];
  globalThis.fetch = async (url, init) => { urls.push(String(url)); return handler(new URL(url), init); };
  return urls;
}

const contract = (option, extra = {}) => ({ option, bid: 1, ask: 1.2, last_trade_price: 1.1, iv: 0.3, delta: 0.5, ...extra });
const stubChain = (options) => stubFetch(() => json({ timestamp: '2026-01-02 15:00:00', data: { current_price: 100, prev_day_close: 99, options } }));

test('a zero bid stays zero while missing bids and zero asks or lasts are null', async () => {
  stubChain([
    contract('ABC990115C00100000', { bid: 0, ask: 0.1, last_trade_price: 0 }),
    contract('ABC990115C00105000', { bid: null }),
    contract('ABC990115C00110000', { bid: 0, ask: 0 }),
  ]);
  const { options: [zero, missing, empty] } = await provider.getOptionChain('ABC');
  assert.deepEqual([zero.bid, zero.ask, zero.mid, zero.last], [0, 0.1, 0.05, null]);
  assert.deepEqual([missing.bid, missing.mid], [null, null]);
  assert.deepEqual([empty.bid, empty.ask, empty.mid], [0, null, null]);
});

test('adjusted contracts are excluded and counted', async () => {
  stubChain([contract('ABC1990115C00100000'), contract('ABC990115C00100000'), contract('ABC1990115P00100000')]);
  const chain = await provider.getOptionChain('ABC');
  assert.deepEqual(chain.options.map((item) => item.contractSymbol), ['ABC990115C00100000']);
  assert.equal(chain.excludedAdjustedContracts, 2);
});

test('legitimate roots are kept', async () => {
  for (const [ticker, roots] of [['SPX', ['SPX', 'SPXW']], ['NDX', ['NDX', 'NDXP']], ['BRK.B', ['BRKB']], ['ABC1', ['ABC1']]]) {
    stubChain(roots.map((root) => contract(`${root}990115C00100000`)));
    const chain = await provider.getOptionChain(ticker);
    assert.equal(chain.options.length, roots.length, ticker);
    assert.equal(chain.excludedAdjustedContracts, 0, ticker);
  }
  stubChain([contract('BRKB1990115C00100000'), contract('BRKB990115C00100000')]);
  assert.equal((await provider.getOptionChain('BRK.B')).excludedAdjustedContracts, 1);
});

test('exercise style follows the contract root', async () => {
  for (const [ticker, root, style] of [['SPX', 'SPXW', 'european'], ['VIX', 'VIX', 'european'], ['OEX', 'OEX', 'american'], ['AAPL', 'AAPL', 'american']]) {
    stubChain([contract(`${root}990115C00100000`)]);
    assert.equal((await provider.getOptionChain(ticker)).options[0].exerciseStyle, style, root);
  }
});

test('the default chain is the earliest live expiration regardless of feed order', async () => {
  stubChain([contract('ABC990716C00100000'), contract('ABC200117C00100000'), contract('ABC990115C00100000')]);
  const chain = await provider.getOptionChain('ABC');
  assert.deepEqual(chain.expirations.map((item) => item.date), ['2020-01-17', '2099-01-15', '2099-07-16']);
  assert.equal(chain.options[0].expiration, '2099-01-15');
  assert.equal(chain.selectedEpoch, chain.expirations[1].epoch);
  assert.equal(chain.delayed, true);
  assert.equal(chain.sourceTimestamp, '2026-01-02 15:00:00');
});

test('all-expired chains fall back to the earliest expiration', async () => {
  stubChain([contract('ABC200221C00100000'), contract('ABC200117C00100000')]);
  assert.equal((await provider.getOptionChain('ABC')).options[0].expiration, '2020-01-17');
});

test('epochs round-trip and expiresAt is 16:00 New York in both DST states', async () => {
  stubChain([contract('ABC270115C00100000'), contract('ABC270716C00100000')]);
  const { expirations } = await provider.getOptionChain('ABC');
  assert.deepEqual(expirations.map((item) => item.expiresAt), ['2027-01-15T21:00:00.000Z', '2027-07-16T20:00:00.000Z']);
  for (const item of expirations) {
    const chain = await provider.getOptionChain('ABC', String(item.epoch));
    assert.equal(chain.selectedEpoch, item.epoch);
    assert.deepEqual([chain.options[0].expiration, chain.options[0].expiresAt], [item.date, item.expiresAt]);
  }
  await assert.rejects(provider.getOptionChain('ABC', '1'), /requested expiration/);
});

test('a malformed contract symbol does not break the chain', async () => {
  stubChain([contract('ABC991315C00100000'), contract('ABC990230C00100000'), contract('junk'), contract('ABC990115C00100000')]);
  const chain = await provider.getOptionChain('ABC');
  assert.deepEqual(chain.expirations.map((item) => item.date), ['2099-01-15']);
});

test('user ticker spellings normalize to one canonical ticker', () => {
  for (const input of ['SPX', '^SPX', '_SPX', '^GSPC', 'spxw']) assert.equal(canonicalTicker(input), 'SPX', input);
  assert.equal(canonicalTicker('BRK-B'), 'BRK.B');
  assert.equal(canonicalTicker('AAPL'), 'AAPL');
  assert.equal(canonicalTicker('_TNX'), '^TNX');
  assert.equal(canonicalTicker('constructor'), 'CONSTRUCTOR');
});

test('each provider receives its own symbol format', async () => {
  const symbols = async (ticker) => {
    const urls = stubFetch(({ hostname }) => {
      if (hostname.includes('cboe')) return json({ data: { options: [contract('X990115C00100000')] } });
      if (hostname.includes('yahoo')) return json({ chart: { result: [{ indicators: { quote: [{ close: [1, null, 2] }] } }] } });
      return json({ data: { companyName: 'Name', summaryData: { MarketCap: { value: '1' } } } });
    });
    const chain = await provider.getOptionChain(ticker);
    assert.deepEqual(await provider.getPriceHistory(ticker), [1, 2]);
    await provider.getFundamentals(ticker);
    return [chain.underlying.ticker, ...urls.slice(0, 3).map((url) => decodeURIComponent(new URL(url).pathname))];
  };
  const paths = (canonical, cboe, yahoo, nasdaq) => [canonical, `/api/global/delayed_quotes/options/${cboe}.json`, `/v8/finance/chart/${yahoo}`, `/api/quote/${nasdaq}/summary`];
  assert.deepEqual(await symbols('^SPX'), paths('SPX', '_SPX', '^GSPC', 'SPX'));
  assert.deepEqual(await symbols('BRK.B'), paths('BRK.B', 'BRK.B', 'BRK-B', 'BRK.B'));
  assert.deepEqual(await symbols('AAPL'), paths('AAPL', 'AAPL', 'AAPL', 'AAPL'));
});

const nasdaqStub = (byClass) => stubFetch((url) => byClass(url.searchParams.get('assetclass'), url.pathname.split('/').pop()));
const etf = (part) => json({ data: part === 'info' ? { companyName: 'Example ETF' } : { summaryData: { Yield: '1.5%', ExDividendDate: { value: 'N/A' } } } });

test('fundamentals retry as etf after empty data or an HTTP error', async () => {
  for (const stocks of [() => json({ data: null }), () => json({}, 404)]) {
    const urls = nasdaqStub((assetClass, part) => (assetClass === 'etf' ? etf(part) : stocks()));
    const result = await provider.getFundamentals('SPY');
    assert.equal(urls.length, 4);
    assert.equal(result.companyName, 'Example ETF');
    assert.equal(result.valuation.marketCap, null);
    assert.ok(Math.abs(result.events.dividendYield - 0.015) < 1e-12);
    assert.equal(result.events.exDividendDate, null);
    assert.equal(result.events.nextEarningsDate, null);
  }
});

test('stocks with data are not retried and a total miss is an error', async () => {
  let urls = nasdaqStub((_, part) => json({ data: part === 'info' ? { companyName: 'Example Inc' } : { summaryData: { MarketCap: { value: '1,234,000' } } } }));
  assert.equal((await provider.getFundamentals('ABC')).valuation.marketCap, 1234000);
  assert.equal(urls.length, 2);
  nasdaqStub(() => json({ data: null }));
  await assert.rejects(provider.getFundamentals('ABC'), /Nasdaq summary data was not returned/);
  urls = nasdaqStub(() => { throw new TypeError('fetch failed'); });
  await assert.rejects(provider.getFundamentals('ABC'), /api\.nasdaq\.com could not be reached/);
  assert.equal(urls.length, 2);
});

test('requests time out after 10 seconds with a readable message', async () => {
  let requested;
  AbortSignal.timeout = (ms) => { requested = ms; return AbortSignal.abort(new DOMException('timed out', 'TimeoutError')); };
  stubFetch((_, init) => { throw init.signal.reason; });
  await assert.rejects(provider.getOptionChain('ABC'), /cdn\.cboe\.com did not respond within 10 seconds/);
  assert.equal(requested, 10_000);
});
