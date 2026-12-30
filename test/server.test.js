import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const serverUrl = new URL('../src/server.js', import.meta.url).href;
// Runs the real server with an offline fetch, so no test reaches a live provider.
const bootstrap = `
  globalThis.fetch = async (url) => String(url).includes('_SPX.json')
    ? new Response(JSON.stringify({ data: { current_price: 100, options: [{ option: 'SPXW990115C00100000', bid: 0, ask: 1 }] } }))
    : new Response('{}', { status: 404 });
  await import(${JSON.stringify(serverUrl)});
`;

let child;
let base;
let log = '';

before(async () => {
  const env = { ...process.env, PORT: '0' };
  delete env.HOST;
  child = spawn(process.execPath, ['--input-type=module', '-e', bootstrap], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server did not start: ${log}`)), 10_000);
    const onData = (chunk) => {
      log += chunk;
      const match = log.match(/running at http:\/\/localhost:(\d+)/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Server exited with ${code}: ${log}`)); });
  });
  base = `http://127.0.0.1:${port}`;
});

after(() => { child?.kill('SIGKILL'); });

test('serves the page on the loopback address', async () => {
  const response = await fetch(`${base}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  await response.arrayBuffer();
});

test('does not listen on other addresses by default', async () => {
  // 127.0.0.2 is loopback too on Linux, but only a wildcard bind would answer on it.
  await assert.rejects(fetch(base.replace('127.0.0.1', '127.0.0.2'), { signal: AbortSignal.timeout(2000) }));
});

test('missing files and directories are a plain 404 without paths', async () => {
  for (const path of ['/missing.js', '/nested/missing', '/app.js/child', '/api/unknown', `/${'a'.repeat(300)}`]) {
    const response = await fetch(base + path);
    const body = await response.text();
    assert.equal(response.status, 404, path);
    assert.deepEqual(JSON.parse(body), { error: 'Not found' });
    assert.ok(!body.includes(root));
  }
});

test('a request that resolves to a directory is a plain 404', async () => {
  // An absolute-form target keeps the empty path segment, which maps to the public directory itself.
  const { port } = new URL(base);
  const result = await new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path: 'http://localhost//' }, async (res) => {
      let body = '';
      for await (const chunk of res) body += chunk;
      resolve({ status: res.statusCode, body });
    }).on('error', reject).end();
  });
  assert.equal(result.status, 404);
  assert.deepEqual(JSON.parse(result.body), { error: 'Not found' });
});

test('all index spellings reach the same canonical chain', async () => {
  for (const spelling of ['SPX', '^SPX', '_SPX', '_spx']) {
    const response = await fetch(`${base}/api/options/${encodeURIComponent(spelling)}`);
    assert.equal(response.status, 200, spelling);
    const chain = await response.json();
    assert.equal(chain.underlying.ticker, 'SPX');
    assert.equal(chain.options[0].bid, 0);
  }
});

test('invalid tickers are rejected and provider errors stay readable', async () => {
  assert.equal((await fetch(`${base}/api/options/A%20B`)).status, 400);
  const response = await fetch(`${base}/api/options/ZZZ`);
  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /Data provider returned 404/);
});

const analyse = (extra) => fetch(`${base}/api/analysis`, {
  method: 'POST',
  body: JSON.stringify({
    option: { ticker: 'SPX', type: 'call', strike: 100, expiration: '2099-01-15', bid: 1, ask: 1.2, mid: 1.1, last: 1, impliedVolatility: 0.2 },
    underlying: { price: 100 }, ...extra,
  }),
});

test('a client cannot override the pricing clock, history, or fundamentals', async () => {
  const response = await analyse({ now: Date.parse('2099-01-14T21:00:00Z'), prices: Array(100).fill(1), fundamentals: { events: { nextEarningsDate: '2099-01-20' } } });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.ok(result.option.daysToExpiration > 1);
  assert.ok(Math.abs(Date.parse(result.generatedAt) - Date.now()) < 60_000);
  assert.equal(result.historicalVolatility[90], null);
  assert.equal(result.eventRiskStatus, 'unknown');
});

test('assumptions and scenarios are honoured, and null means not supplied', async () => {
  const custom = await (await analyse({ assumptions: { volatility: 0.5 }, scenarios: [{ id: 'x', name: 'X', spotChange: 0, volatilityChange: 0, days: 5 }] })).json();
  assert.equal(custom.assumptions.volatility, 0.5);
  assert.deepEqual(custom.scenarios.map(({ id, days }) => [id, days]), [['x', 5]]);
  const empty = await analyse({ assumptions: null, scenarios: null, quoteTimestamp: null });
  assert.equal(empty.status, 200);
  assert.equal((await empty.json()).scenarios.length, 3);
});
