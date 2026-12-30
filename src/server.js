import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { CboeDelayedProvider } from './data/providers/cboe-delayed.js';
import { canonicalTicker } from './data/symbols.js';
import { MarketDataService } from './data/market-data-service.js';
import { createAnalysis } from './services/analysis-service.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const publicDir = join(root, 'public');
const data = new MarketDataService(new CboeDelayedProvider(), config.cache.ttlMs);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

function send(res, status, body, contentType = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body));
}

async function jsonBody(req) {
  let body = '';
  for await (const chunk of req) { body += chunk; if (body.length > 1_000_000) throw new Error('Request body is too large.'); }
  return body ? JSON.parse(body) : {};
}

function tickerFrom(pathname, prefix) {
  const ticker = decodeURIComponent(pathname.slice(prefix.length)).toUpperCase();
  if (!/^[A-Z0-9.\-^=_]{1,15}$/.test(ticker)) throw new Error('Ticker format is invalid.');
  return canonicalTicker(ticker);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (req.method === 'GET' && url.pathname.startsWith('/api/options/')) {
      const ticker = tickerFrom(url.pathname, '/api/options/');
      const expiration = url.searchParams.get('expiration');
      return send(res, 200, await data.optionChain(ticker, expiration || undefined));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/fundamentals/')) {
      const ticker = tickerFrom(url.pathname, '/api/fundamentals/');
      return send(res, 200, await data.fundamentals(ticker));
    }
    if (req.method === 'POST' && url.pathname === '/api/analysis') {
      const body = await jsonBody(req);
      const ticker = canonicalTicker(body.option?.ticker);
      const [history, fundamentals] = await Promise.all([
        data.priceHistory(ticker).catch(() => ({ prices: [], historyError: 'Historical prices were unavailable.' })),
        data.fundamentals(ticker).catch(() => ({ fundamentals: null, fundamentalsError: 'Fundamentals were unavailable.' })),
      ]);
      // Only these fields come from the client. Anything else, such as the pricing clock, stays under server control.
      const result = createAnalysis({
        option: body.option, underlying: body.underlying,
        assumptions: body.assumptions ?? undefined, scenarios: body.scenarios ?? undefined,
        prices: history.prices, fundamentals: fundamentals.fundamentals,
      });
      return send(res, 200, { ...result, dataQuality: { source: data.provider.name, quoteTimestamp: body.quoteTimestamp || null, historyError: history.historyError || null, fundamentalsError: fundamentals.fundamentalsError || null } });
    }
    const requested = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\//, '');
    const file = normalize(join(publicDir, requested));
    if (!file.startsWith(publicDir)) return send(res, 403, { error: 'Forbidden' });
    let content;
    try {
      content = await readFile(file);
    } catch (error) {
      if (['ENOENT', 'EISDIR', 'ENOTDIR', 'ENAMETOOLONG'].includes(error.code)) return send(res, 404, { error: 'Not found' });
      throw error;
    }
    return send(res, 200, content, mime[extname(file)] || 'application/octet-stream');
  } catch (error) {
    const status = /invalid|too large/i.test(error.message) ? 400 : 502;
    if (status >= 500) console.error(error);
    // Filesystem errors carry absolute paths in their message; those stay in the server log.
    if (error.path || error.message.includes(root)) return send(res, 500, { error: 'Unexpected server error.' });
    return send(res, status, { error: error.message, guidance: 'No synthetic data has been substituted. Check the symbol, market availability, and provider connection.' });
  }
});

const port = Number(process.env.PORT || 3000);
// Local only by default. Set HOST (for example 0.0.0.0) to accept connections from other machines.
const host = process.env.HOST || '127.0.0.1';
server.listen(port, host, () => console.log(`Options Research Platform running at http://${host === '127.0.0.1' ? 'localhost' : host}:${server.address().port}`));
