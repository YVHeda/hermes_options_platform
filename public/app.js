const state = { ticker: null, chain: null, loadedEpoch: null, loadingChain: false, analyzing: false, fundamentalsPending: false, optionType: 'call', selected: null, analysis: null, sort: { key: 'strike', ascending: true }, fundamentals: null };
// Each counter names the newest request of its kind. A response whose id is no longer current is ignored.
const requests = { chain: 0, fundamentals: 0, analysis: 0 };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fmtMoney = (value) => Number.isFinite(value) ? usd.format(value) : '—';
const fmtNumber = (value, digits = 2) => Number.isFinite(value) ? Number(value).toFixed(digits) : '—';
const fmtPct = (value, digits = 1) => Number.isFinite(value) ? `${(value * 100).toFixed(digits)}%` : '—';
const fmtCompact = (value) => Number.isFinite(value) ? compact.format(value) : '—';
const UNAVAILABLE = 'Unavailable';
const moneyOrUnavailable = (value) => Number.isFinite(value) ? fmtMoney(value) : UNAVAILABLE;
const pctOrUnavailable = (value) => Number.isFinite(value) ? fmtPct(value) : UNAVAILABLE;
const escapeHtml = (value) => String(value ?? '—').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;' })[char]);

function setNotice(message, type = 'info') { const el = $('#notice'); el.textContent = message; el.className = `notice ${type}`; }
function setStatus(text, status = '') { const el = $('#data-status'); el.innerHTML = '<span></span> ' + escapeHtml(text); el.className = `live-indicator ${status}`; }
function optionLabel(option) { return `${option.ticker} ${option.expiration} ${option.strike}${option.type === 'call' ? 'C' : 'P'}`; }
function renderValue(label, value) { return `<div><span>${label}</span><strong>${value}</strong></div>`; }
const DAY_MS = 86400000;
const newYorkDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: 'numeric', day: 'numeric' });
function newYorkDayNumber(instant) { const part = Object.fromEntries(newYorkDate.formatToParts(instant).map(({ type, value }) => [type, Number(value)])); return Date.UTC(part.year, part.month - 1, part.day) / DAY_MS; }
/** Whole New York calendar days, for display only. */
function dte({ expiresAt }) { const at = Date.parse(expiresAt); return Number.isFinite(at) ? Math.max(0, newYorkDayNumber(at) - newYorkDayNumber(Date.now())) : null; }
/** Fractional days, for calculations. */
function remainingDays({ expiresAt }) { const at = Date.parse(expiresAt); return Number.isFinite(at) ? Math.max(0, (at - Date.now()) / DAY_MS) : null; }
function dteLabel(item) { const days = dte(item); return days === null ? 'DTE unavailable' : `${days} DTE`; }
function fmtDuration(days) {
  if (!Number.isFinite(days)) return UNAVAILABLE;
  if (days <= 0) return 'At expiry';
  const minutes = Math.round(days * 1440);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  if (days < 2) return `${(days * 24).toFixed(1)} hours`;
  return `${Number(days.toFixed(1))} days`;
}
/** Timestamps without a stated zone are shown exactly as supplied, because converting them would mean guessing the zone. */
function hasZone(timestamp) { return /\d{2}:\d{2}.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp); }
function fmtSourceTime(timestamp) {
  if (!timestamp) return 'Quote time not supplied';
  const text = String(timestamp).trim();
  return hasZone(text) && Number.isFinite(Date.parse(text)) ? new Date(text).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }) : text;
}
function fmtSourceDate(timestamp) {
  if (!timestamp) return '—';
  const text = String(timestamp).trim();
  return hasZone(text) && Number.isFinite(Date.parse(text)) ? new Date(text).toLocaleDateString() : text.split(/[T ]/)[0];
}

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

async function loadChain(ticker, expiration) {
  if (!ticker) return setNotice('Enter a ticker symbol first.', 'error');
  const requestId = ++requests.chain;
  requests.analysis += 1; state.analyzing = false; state.loadingChain = true; updateAnalyzeButton();
  setStatus('Loading delayed market data…'); setNotice(`Fetching the listed option chain for ${ticker}.`, 'info');
  $('#market-strip').classList.add('disabled-until-data');
  try {
    const data = await api(`/api/options/${encodeURIComponent(ticker)}${expiration ? `?expiration=${encodeURIComponent(expiration)}` : ''}`);
    if (requestId !== requests.chain) return;
    if (!data.underlying || !Array.isArray(data.options) || !Array.isArray(data.expirations)) throw new Error('The option chain response was incomplete.');
    const cached = data.cacheStatus === 'cached';
    state.loadingChain = false; state.ticker = data.underlying.ticker || ticker; state.chain = data; state.selected = null; state.analysis = null;
    state.loadedEpoch = data.selectedEpoch ?? expiration ?? data.expirations[0]?.epoch ?? null;
    $('#analysis-section').classList.add('hidden'); $('#underlying-symbol').textContent = state.ticker;
    $('#underlying-price').textContent = fmtMoney(data.underlying.price); $('#chain-source').textContent = data.source;
    renderChainTime(data); renderExpirations(data.expirations, state.loadedEpoch); renderChain(); clearSelection();
    $('#market-strip').classList.remove('disabled-until-data'); setStatus(cached ? 'Delayed market data (cached)' : 'Delayed market data', 'live');
    const excluded = data.excludedAdjustedContracts > 0 ? ` ${data.excludedAdjustedContracts} adjusted (non-standard) contracts were left out.` : '';
    setNotice(`${data.options.length} contracts loaded from ${data.source}.${excluded} Select a contract to calculate transparent model estimates.`, 'success');
    loadFundamentals(state.ticker);
  } catch (error) {
    if (requestId !== requests.chain) return;
    state.loadingChain = false; updateAnalyzeButton();
    let kept = '';
    if (state.chain) {
      const select = $('#expiration-select'); select.value = String(state.loadedEpoch);
      $('#market-strip').classList.remove('disabled-until-data');
      const date = state.chain.expirations.find((item) => String(item.epoch) === String(state.loadedEpoch))?.date;
      kept = ` The page still shows the previously loaded ${state.ticker} chain${date ? ` for ${date}` : ''}.`;
    }
    setStatus(state.chain ? 'Request failed, showing earlier data' : 'Market data unavailable', 'error');
    setNotice(`Could not load ${ticker}: ${error.message} No synthetic data has been substituted.${kept}`, 'error');
  }
}

function renderChainTime(chain) {
  const fetched = new Date(chain.fetchedAt); const stamp = String(chain.sourceTimestamp || '').trim();
  $('#chain-timestamp').textContent = fmtSourceTime(stamp);
  $('#chain-time-note').textContent = [stamp && !hasZone(stamp) ? 'Time zone not stated' : '', Number.isFinite(fetched.getTime()) ? `Retrieved ${fetched.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}` : ''].filter(Boolean).join(' · ');
}

async function loadFundamentals(ticker) {
  const requestId = ++requests.fundamentals;
  state.fundamentals = null; state.fundamentalsPending = true; $('#company-name').textContent = 'Loading company details…';
  let fundamentals = null;
  try { fundamentals = (await api(`/api/fundamentals/${encodeURIComponent(ticker)}`)).fundamentals ?? null; } catch { /* Shown as unavailable below. */ }
  if (requestId !== requests.fundamentals) return;
  state.fundamentals = fundamentals; state.fundamentalsPending = false;
  $('#company-name').textContent = fundamentals ? fundamentals.companyName || 'Company name unavailable' : 'Fundamentals unavailable';
  if (state.analysis) renderFundamentals(state.analysis);
}

function renderExpirations(expirations, activeEpoch) {
  const select = $('#expiration-select');
  select.innerHTML = expirations.map((item) => `<option value="${item.epoch}" ${String(item.epoch) === String(activeEpoch) ? 'selected' : ''}>${item.date} · ${dteLabel(item)}</option>`).join(''); select.disabled = false;
}

function renderChain() {
  const tbody = $('#chain-table tbody'); if (!state.chain) return;
  const filterText = $('#strike-filter').value.trim();
  const filter = filterText === '' ? null : Number(filterText);
  let contracts = state.chain.options.filter((option) => option.type === state.optionType && (filter === null || !Number.isFinite(filter) || option.strike === filter));
  const { key, ascending } = state.sort;
  const sortValue = (option) => key === 'delta' ? approximateDelta(option) : option[key];
  contracts = contracts.map((option) => ({ option, value: sortValue(option) })).sort((a, b) => {
    const aMissing = !Number.isFinite(a.value), bMissing = !Number.isFinite(b.value);
    if (aMissing || bMissing) return aMissing - bMissing; // Missing values stay last in both directions.
    return (a.value - b.value) * (ascending ? 1 : -1);
  }).map(({ option }) => option);
  $('#chain-count').textContent = `${contracts.length} ${state.optionType} contracts`;
  if (!contracts.length) { tbody.innerHTML = '<tr class="empty-row"><td colspan="10">No listed contracts match this filter.</td></tr>'; return; }
  tbody.innerHTML = contracts.map((option) => {
    const mid = option.mid; const isSelected = option.contractSymbol === state.selected?.contractSymbol;
    const delta = fmtNumber(approximateDelta(option), 2);
    return `<tr class="contract-row ${isSelected ? 'selected' : ''}" data-contract="${escapeHtml(option.contractSymbol)}"><td><strong>${fmtMoney(option.strike)}</strong></td><td>${fmtMoney(option.bid)}</td><td>${fmtMoney(option.ask)}</td><td>${fmtMoney(mid)}</td><td>${fmtMoney(option.last)}</td><td>${fmtCompact(option.volume)}</td><td>${fmtCompact(option.openInterest)}</td><td>${fmtPct(option.impliedVolatility)}</td><td>${delta}</td><td>${escapeHtml(fmtSourceDate(option.quoteTimestamp))}</td></tr>`;
  }).join('');
}

function approximateDelta(option) {
  const days = remainingDays(option);
  if (!(option.impliedVolatility > 0) || !state.chain?.underlying?.price || !(days > 0)) return null;
  // Client deliberately only displays a quick table approximation; authoritative Greeks are server calculated after selection.
  const s = state.chain.underlying.price, k = option.strike, t = days / 365, v = option.impliedVolatility;
  const d1 = (Math.log(s / k) + (.0425 + .5 * v * v) * t) / (v * Math.sqrt(t));
  const cdf = (x) => .5 * (1 + erf(Math.abs(x) / Math.sqrt(2)) * Math.sign(x));
  return option.type === 'call' ? cdf(d1) : cdf(d1) - 1;
}
function erf(x) { const t = 1/(1+.3275911*x); return 1-(((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t)*Math.exp(-x*x); }

function selectOption(symbol) {
  const next = state.chain?.options.find((option) => option.contractSymbol === symbol); if (!next) return;
  if (state.analyzing && next !== state.selected) {
    requests.analysis += 1; state.analyzing = false;
    setNotice(`The analysis of ${optionLabel(state.selected)} was cancelled because you selected another contract.`, 'info');
  }
  state.selected = next;
  renderChain(); const option = state.selected; const market = option.mid ?? option.last;
  $('#selected-name').textContent = optionLabel(option); $('#option-badge').textContent = option.type === 'call' ? 'CALL' : 'PUT'; $('#option-badge').className = 'pill blue';
  $('#selected-details').className = 'key-grid'; $('#selected-details').innerHTML = [
    renderValue('Bid / Ask', `${fmtMoney(option.bid)} / ${fmtMoney(option.ask)}`), renderValue('Mid price', fmtMoney(option.mid)),
    renderValue('Last trade', fmtMoney(option.last)), renderValue('Expiration', `${option.expiration} · ${dteLabel(option)}`),
    renderValue('Volume / OI', `${fmtCompact(option.volume)} / ${fmtCompact(option.openInterest)}`), renderValue('Implied vol.', fmtPct(option.impliedVolatility)),
  ].join(''); updateAnalyzeButton(); $('#analyze-button').textContent = `Analyze ${option.type === 'call' ? 'call' : 'put'} →`;
  if (!Number.isFinite(market)) setNotice('This contract has no usable mid or last price. Model estimates may still be calculated, but a market comparison will be unavailable.', 'info');
}
function clearSelection() { $('#selected-name').textContent = 'No option selected'; $('#option-badge').textContent = 'Awaiting data'; $('#option-badge').className = 'pill neutral'; $('#selected-details').className = 'key-grid muted-empty'; $('#selected-details').textContent = 'Select a row in the option chain to see its quote, liquidity, and valuation inputs.'; updateAnalyzeButton(); }
function updateAnalyzeButton() { $('#analyze-button').disabled = !state.selected || state.analyzing || state.loadingChain; }

async function analyze() {
  if (!state.selected || !state.chain || state.analyzing || state.loadingChain) return;
  const requestId = ++requests.analysis; state.analyzing = true; updateAnalyzeButton();
  setNotice(`Calculating model estimates for ${optionLabel(state.selected)} using the selected delayed quote.`, 'info');
  try {
    const result = await api('/api/analysis', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ option: state.selected, underlying: state.chain.underlying, quoteTimestamp: state.chain.sourceTimestamp ?? null }) });
    if (requestId !== requests.analysis) return;
    state.analysis = result; renderAnalysis(result); $('#analysis-section').classList.remove('hidden'); $('#analysis-section').scrollIntoView({ behavior:'smooth', block:'start' });
    setNotice('Analysis complete. Review the assumptions, liquidity warnings, and limitations before interpreting the comparison.', 'success');
  } catch (error) { if (requestId === requests.analysis) setNotice(`${error.message} The contract was not analyzed with fallback values.`, 'error'); }
  finally { if (requestId === requests.analysis) { state.analyzing = false; updateAnalyzeButton(); } }
}

const isEuropean = (a) => a.option.exerciseStyle === 'european';
const headlineModel = (a) => isEuropean(a) ? 'Black–Scholes' : 'American binomial tree';
function noMarketPriceReason(a) { return a.market.lastTradeStale ? 'Last trade rejected: too old or outside the current quote' : 'No usable quote'; }

function renderAnalysis(a) {
  const m = a.market, miss = a.mispricing, c = a.confidence; const className = miss.classification.includes('Under') ? 'good' : miss.classification.includes('Over') ? 'bad' : 'neutral';
  $('#analysis-timestamp').textContent = `Calculated ${new Date(a.generatedAt).toLocaleString()} · ${a.dataQuality.source} · Quotes: ${fmtSourceTime(a.dataQuality.quoteTimestamp)}`;
  $('#classification').textContent = miss.classification; $('#classification').style.color = className === 'bad' ? 'var(--red)' : className === 'neutral' ? 'var(--gold)' : 'var(--teal)';
  $('#classification-copy').textContent = Number.isFinite(miss.percentage) ? `The ${headlineModel(a)} estimate is ${fmtPct(Math.abs(miss.percentage))} ${miss.percentage >= 0 ? 'above' : 'below'} the displayed market price.` : miss.reason || 'No valuation comparison is available.';
  $('#market-price').textContent = moneyOrUnavailable(m.marketPrice); $('#price-method').textContent = m.marketPrice === null ? noMarketPriceReason(a) : `Uses ${m.priceMethod}`;
  const vv = a.valuationVolatility; const hasFairValue = Number.isFinite(a.consensus.estimatedValue);
  $('#fair-value').textContent = moneyOrUnavailable(a.consensus.estimatedValue); $('#model-range').textContent = hasFairValue ? `${headlineModel(a)} · range ${fmtMoney(a.consensus.low)} to ${fmtMoney(a.consensus.high)}` : 'No independent volatility available';
  $('#mispricing').textContent = pctOrUnavailable(miss.percentage); $('#mispricing-amount').textContent = Number.isFinite(miss.absolute) ? `Difference ${fmtMoney(miss.absolute)}` : 'No comparison possible';
  $('#confidence-score').textContent = c.score; $('#confidence-meter').style.width = `${c.score}%`;
  $('#confidence-note').textContent = c.score >= 70 ? 'Solid evidence, with stated caveats' : c.score >= 45 ? 'Moderate evidence; inspect caveats' : 'Limited reliability; verify inputs';
  $('#model-list').innerHTML = a.models.map((model) => `<div class="model-line"><span>${escapeHtml(model.name)}<small>${escapeHtml(model.note)}</small></span><strong>${moneyOrUnavailable(model.value)}</strong></div>`).join('')
    + `<div class="model-line"><span>Volatility used for these values<small>${escapeHtml(vv.source)}</small></span><strong id="valuation-volatility">${pctOrUnavailable(vv.value)}</strong></div>`;
  $('#model-foot').textContent = Number.isFinite(vv.value)
    ? `Estimated fair value is the ${headlineModel(a)} result, because this contract is treated as ${isEuropean(a) ? 'European' : 'American'} style. ${vv.lookback ? `It uses ${vv.lookback}-day realized volatility, not this option's implied volatility, so the comparison with the market price is not circular.` : ''}`
    : "Fair value was not calculated because no realized volatility is available. The option's own implied volatility is not used as a substitute, because that would only repeat the market price.";
  const l = a.liquidity; $('#liquidity-pill').textContent = l.classification; $('#liquidity-pill').className = `pill ${l.classification.includes('High') ? 'good' : l.classification.includes('Low') ? 'bad' : 'neutral'}`;
  $('#liquidity-grid').innerHTML = [renderValue('BID / ASK SPREAD', fmtMoney(l.spread)), renderValue('SPREAD / MID', fmtPct(l.spreadPct)), renderValue('VOLUME', fmtCompact(l.volume)), renderValue('OPEN INTEREST', fmtCompact(l.openInterest)), renderValue('VOLUME / OI', fmtNumber(l.volumeToOi, 2)), renderValue('LAST TRADED', a.option.quoteTimestamp ? escapeHtml(fmtSourceDate(a.option.quoteTimestamp)) : 'Not supplied')].join('');
  $('#liquidity-warnings').innerHTML = l.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('');
  const hv = a.historicalVolatility; $('#volatility-grid').innerHTML = [renderValue('CHAIN IV', fmtPct(a.assumptions.volatility)), renderValue('FAIR VALUE USES', pctOrUnavailable(vv.value)), ...[20,30,60,90].map((n) => renderValue(`${n}-DAY REALIZED`, fmtPct(hv[n])))].join('');
  $('#iv-premium').textContent = a.ivPremiumVs90Day === null ? '90D history unavailable' : `IV ${a.ivPremiumVs90Day >= 0 ? '+' : ''}${fmtPct(a.ivPremiumVs90Day)} vs 90D`;
  $('#iv-premium').className = `pill ${a.ivPremiumVs90Day !== null && Math.abs(a.ivPremiumVs90Day) < .1 ? 'good' : 'neutral'}`;
  renderGreeks(a.greeks); renderProbability(a); renderScenarios(a); renderAssumptions(a); renderFundamentals(a); renderSummary(a); $('#global-warnings').innerHTML = a.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('');
}

function renderGreeks(g) {
  const data = [ ['Delta',g.delta,'Approx. option-price change for a $1 stock move'], ['Gamma',g.gamma,'How quickly delta can change'], ['Theta',g.theta,'Estimated daily time decay'], ['Vega',g.vega,'Change per 1-point IV move'], ['Rho',g.rho,'Change per 1-point rate move'] ];
  $('#greeks-grid').innerHTML = data.map(([name,value,explanation]) => `<div class="greek"><strong>${fmtNumber(value, 3)}</strong><span>${name}<br/>${explanation}</span></div>`).join('');
}
function renderProbability(a) {
  const p = a.probability; $('#probability-itm').textContent = `${fmtPct(p.probabilityItm)} ITM probability`; $('#probability-grid').innerHTML = [renderValue('BREAK-EVEN',moneyOrUnavailable(p.breakEven)),renderValue('EXPECTED MOVE',Number.isFinite(p.expectedMove)?`±${fmtMoney(p.expectedMove)}`:UNAVAILABLE),renderValue('TO STRIKE',fmtPct(p.distanceToStrike)),renderValue('MAX LOSS',moneyOrUnavailable(p.maxLoss))].join(''); renderPayoffChart(a);
}
function renderPayoffChart(a) {
  const svg = $('#payoff-chart'); const hasPrice = Number.isFinite(a.market.marketPrice); svg.classList.toggle('hidden', !hasPrice); $('#payoff-message').classList.toggle('hidden', hasPrice);
  if (!hasPrice) { svg.innerHTML = ''; return; }
  const { spot, strike, type } = a.assumptions; const premium = a.market.marketPrice; const min = Math.max(0, Math.min(spot,strike)*.62), max = Math.max(spot,strike)*1.38; const width=540,height=230,left=38,right=18,top=20,bottom=32; const x=(value)=>left+(value-min)/(max-min)*(width-left-right); const pnl=(price)=>type==='call'?Math.max(price-strike,0)-premium:Math.max(strike-price,0)-premium; const vals=Array.from({length:41},(_,i)=>min+(max-min)*i/40); const range=Math.max(...vals.map(v=>Math.abs(pnl(v))),premium,1); const y=(value)=>top+(range-value)/(range*2)*(height-top-bottom); const line=vals.map((v,i)=>`${i?'L':'M'}${x(v).toFixed(1)},${y(pnl(v)).toFixed(1)}`).join(' '); const be = a.probability.breakEven;
  svg.innerHTML = `<line x1="${left}" x2="${width-right}" y1="${y(0)}" y2="${y(0)}" stroke="#b5c2c9"/><line x1="${x(spot)}" x2="${x(spot)}" y1="${top}" y2="${height-bottom}" stroke="#2783b7" stroke-dasharray="4 4"/><line x1="${x(strike)}" x2="${x(strike)}" y1="${top}" y2="${height-bottom}" stroke="#d29a38" stroke-dasharray="3 3"/><path d="${line}" fill="none" stroke="#1c897a" stroke-width="3"/><circle cx="${x(be)}" cy="${y(0)}" r="4" fill="#1c897a"/><text x="${x(spot)}" y="${height-10}" text-anchor="middle" fill="#357094" font-size="10">Underlying ${fmtMoney(spot)}</text><text x="${x(strike)}" y="${top+10}" text-anchor="middle" fill="#a56c19" font-size="10">Strike</text><text x="${x(be)}" y="${y(0)-8}" text-anchor="middle" fill="#167467" font-size="10">Break-even</text><text x="5" y="${y(0)+3}" fill="#829099" font-size="9">0</text>`;
}
/** The slider moves in whole days, or in 15-minute steps for contracts within two days of expiry. Its last step is the exact remaining time. */
function timeScale(a) { const total = Math.max(0, a.option.timeToExpirationDays); const unit = total > 2 ? 1 : 1 / 96; return { total, unit, steps: Math.ceil(total / unit) }; }
function scenarioDays(a) { const { total, unit, steps } = timeScale(a); const step = Number($('#days-slider').value); return step >= steps ? total : step * unit; }
function renderScenarios(a) {
  const slider = $('#days-slider'); const scale = timeScale(a); slider.min = 0; slider.max = scale.steps; slider.value = scale.steps; slider.disabled = scale.steps === 0; $('#scenario-model').textContent = `${headlineModel(a)} scenario`;
  $('#scenario-table').innerHTML = a.scenarios.map((s) => `<tr><td><strong>${s.name}</strong></td><td>${fmtMoney(s.input.spot)}</td><td>${fmtPct(s.input.volatility)}</td><td>${fmtDuration(s.days)}</td><td>${moneyOrUnavailable(s.theoreticalValue)}</td><td class="${!Number.isFinite(s.potentialPnl) ? '' : s.potentialPnl >= 0 ? 'cell-good' : 'cell-warn'}">${!Number.isFinite(s.potentialPnl) ? UNAVAILABLE : `${s.potentialPnl >= 0 ? '+' : ''}${fmtMoney(s.potentialPnl)}`}</td></tr>`).join(''); updateLiveScenario();
}
function blackScholes(input) { const {spot,strike,time,rate,volatility,dividendYield,type}=input; if(time<=0||volatility<=0)return type==='call'?Math.max(spot-strike,0):Math.max(strike-spot,0); const n=(x)=>.5*(1+erf(Math.abs(x)/Math.sqrt(2))*Math.sign(x)); const d1=(Math.log(spot/strike)+(rate-dividendYield+.5*volatility**2)*time)/(volatility*Math.sqrt(time)),d2=d1-volatility*Math.sqrt(time); return type==='call'?spot*Math.exp(-dividendYield*time)*n(d1)-strike*Math.exp(-rate*time)*n(d2):strike*Math.exp(-rate*time)*n(-d2)-spot*Math.exp(-dividendYield*time)*n(-d1); }
/** Mirrors the server's CRR tree so the sliders agree with the scenario table for American contracts. */
function americanTree(input, steps = 300) {
  const { spot, strike, time, rate, volatility, dividendYield, type } = input; const payoff = (price) => Math.max(type === 'call' ? price - strike : strike - price, 0);
  if (time <= 0 || volatility <= 0) return payoff(spot);
  const dt = time / steps, up = Math.exp(volatility * Math.sqrt(dt)), down = 1 / up, p = (Math.exp((rate - dividendYield) * dt) - down) / (up - down), discount = Math.exp(-rate * dt);
  if (!(p >= 0 && p <= 1)) return Math.max(blackScholes(input), payoff(spot)); // The tree is undefined at near-zero volatility.
  const values = Array.from({ length: steps + 1 }, (_, i) => payoff(spot * up ** (steps - 2 * i)));
  for (let level = steps - 1; level >= 0; level -= 1) for (let i = 0; i <= level; i += 1) values[i] = Math.max(discount * (p * values[i] + (1 - p) * values[i + 1]), payoff(spot * up ** (level - 2 * i)));
  return values[0];
}
function updateLiveScenario() { const a=state.analysis;if(!a)return; const move=Number($('#spot-change').value)/100, volMove=Number($('#vol-change').value)/100, days=scenarioDays(a); $('#spot-change-output').textContent=`${move>=0?'+':''}${(move*100).toFixed(0)}%`;$('#vol-change-output').textContent=`${volMove>=0?'+':''}${(volMove*100).toFixed(0)} pts`;$('#days-output').textContent=fmtDuration(days); const input={...a.assumptions,spot:a.assumptions.spot*(1+move),volatility:Math.max(.001,a.assumptions.volatility+volMove),time:days/365}; const value=isEuropean(a)?blackScholes(input):americanTree(input), pnl=!Number.isFinite(a.market.marketPrice)?null:value-a.market.marketPrice; $('#live-scenario').innerHTML=`With a <strong>${fmtPct(move)}</strong> stock move, <strong>${volMove>=0?'+':''}${(volMove*100).toFixed(0)} volatility points</strong>, and <strong>${days<=0?'no time':fmtDuration(days)}</strong> remaining: estimated ${headlineModel(a)} value <strong>${fmtMoney(value)}</strong>${pnl===null?'':`, or <strong>${pnl>=0?'+':''}${fmtMoney(pnl)}</strong> versus the displayed delayed market price`}.`;
}
function renderAssumptions(a) { const d = a.assumptions, vv = a.valuationVolatility; const entries=[['Underlying price',fmtMoney(d.spot),d.sources.spot],['Strike',fmtMoney(d.strike),'Selected option contract'],['Time to expiry',fmtDuration(d.time*365), 'Remaining time to the 4:00 pm New York close, on a 365-day year'],['Valuation volatility (fair value)',pctOrUnavailable(vv.value),vv.source],['Volatility for Greeks, probability, and scenarios',fmtPct(d.volatility),d.sources.volatility],['Risk-free rate',fmtPct(d.rate),d.sources.rate],['Dividend yield',fmtPct(d.dividendYield),d.sources.dividendYield]]; $('#assumption-list').innerHTML=entries.map(([name,value,source])=>`<div class="assumption"><span>${name}</span><strong>${value}</strong><small>${escapeHtml(source)}</small></div>`).join(''); }
function renderFundamentals(a) { const f=state.fundamentals; const status=a.eventRiskStatus; $('#event-pill').textContent=status==='before-expiry'?'Earnings before expiry':status==='after-expiry'?'Earnings after expiry':'Earnings date unknown'; $('#event-pill').className=`pill ${status==='before-expiry'?'bad':'neutral'}`; if(!f&&state.fundamentalsPending){$('#fundamentals-list').innerHTML='<p class="empty-copy">Fundamental data is loading.</p>';return;} if(!f){$('#fundamentals-list').innerHTML='<p class="empty-copy">Provider fundamental data is unavailable. It is not replaced with estimates.</p>';return;} const metrics=[['MARKET CAP',fmtCompact(f.valuation.marketCap)],['P/E',fmtNumber(f.valuation.pe,1)],['FORWARD P/E',fmtNumber(f.valuation.forwardPe,1)],['EV / EBITDA',fmtNumber(f.valuation.evToEbitda,1)],['FREE CASH FLOW',fmtCompact(f.financialPosition.freeCashflow)],['DEBT',fmtCompact(f.financialPosition.debt)],['OPERATING MARGIN',fmtPct(f.profitability.operatingMargin)],['RETURN ON EQUITY',fmtPct(f.profitability.roe)],['NEXT EARNINGS',f.events.nextEarningsDate||'—'],['EX-DIVIDEND',f.events.exDividendDate||'—']]; $('#fundamentals-list').innerHTML=metrics.map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join(''); }
function renderSummary(a) { const m=a.mispricing,c=a.confidence; const comparable=Number.isFinite(m.percentage); const vv=a.valuationVolatility; const positives=c.positive.length?c.positive:['The available evidence is limited.']; const cautions=c.caution.length?c.caution:['Model estimates still depend on their stated assumptions.']; $('#summary-text').innerHTML=`<p>${comparable?`This ${a.option.type} appears <strong>${escapeHtml(m.classification.toLowerCase())}</strong> relative to the ${headlineModel(a)} estimate, which uses a volatility of ${fmtPct(vv.value)} (${escapeHtml(vv.source)}).`:`<strong>No valuation comparison is available.</strong> ${escapeHtml(m.reason)}`} Market price: ${moneyOrUnavailable(a.market.marketPrice)}. Estimated value: ${moneyOrUnavailable(a.consensus.estimatedValue)}. Estimate confidence is <strong>${c.score}/100</strong>.</p><h3>Why this comparison may be useful</h3><ul>${positives.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul><h3>Main reasons it could mislead</h3><ul>${cautions.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul>`; }

$('#search-form').addEventListener('submit',(event)=>{event.preventDefault();loadChain($('#ticker').value.trim().toUpperCase());}); $('#expiration-select').addEventListener('change',(event)=>loadChain(state.ticker,event.target.value)); $('#strike-filter').addEventListener('input',renderChain); $('#chain-table').addEventListener('click',(event)=>{const row=event.target.closest('[data-contract]');if(row)selectOption(row.dataset.contract);}); $('#analyze-button').addEventListener('click',analyze); $$('.seg').forEach(button=>button.addEventListener('click',()=>{state.optionType=button.dataset.type;$$('.seg').forEach(b=>b.classList.toggle('active',b===button));renderChain();})); $$('#chain-table th[data-sort]').forEach(th=>th.addEventListener('click',()=>{const key=th.dataset.sort;state.sort={key,ascending:state.sort.key===key?!state.sort.ascending:true};renderChain();})); ['spot-change','vol-change','days-slider'].forEach(id=>$('#'+id).addEventListener('input',updateLiveScenario));
