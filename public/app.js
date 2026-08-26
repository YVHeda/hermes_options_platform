const state = { ticker: null, chain: null, optionType: 'call', selected: null, analysis: null, sort: { key: 'strike', ascending: true }, fundamentals: null };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fmtMoney = (value) => Number.isFinite(value) ? usd.format(value) : '—';
const fmtNumber = (value, digits = 2) => Number.isFinite(value) ? Number(value).toFixed(digits) : '—';
const fmtPct = (value, digits = 1) => Number.isFinite(value) ? `${(value * 100).toFixed(digits)}%` : '—';
const fmtCompact = (value) => Number.isFinite(value) ? compact.format(value) : '—';
const escapeHtml = (value) => String(value ?? '—').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#039;','"':'&quot;' })[char]);

function setNotice(message, type = 'info') { const el = $('#notice'); el.textContent = message; el.className = `notice ${type}`; }
function setStatus(text, status = '') { const el = $('#data-status'); el.innerHTML = '<span></span> ' + escapeHtml(text); el.className = `live-indicator ${status}`; }
function optionLabel(option) { return `${option.ticker} ${option.expiration} ${option.strike}${option.type === 'call' ? 'C' : 'P'}`; }
function renderValue(label, value) { return `<div><span>${label}</span><strong>${value}</strong></div>`; }
function dte(expiration) { return Math.max(0, Math.ceil((new Date(`${expiration}T16:00:00Z`) - Date.now()) / 86400000)); }

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

async function loadChain(expiration) {
  const ticker = $('#ticker').value.trim().toUpperCase();
  if (!ticker) return setNotice('Enter a ticker symbol first.', 'error');
  setStatus('Loading live market data…'); setNotice(`Fetching the listed option chain for ${ticker}.`, 'info');
  $('#market-strip').classList.add('disabled-until-data');
  try {
    const data = await api(`/api/options/${encodeURIComponent(ticker)}${expiration ? `?expiration=${expiration}` : ''}`);
    state.ticker = ticker; state.chain = data; state.selected = null; state.analysis = null;
    $('#analysis-section').classList.add('hidden'); $('#underlying-symbol').textContent = ticker;
    $('#underlying-price').textContent = fmtMoney(data.underlying.price); $('#chain-source').textContent = data.source;
    $('#chain-timestamp').textContent = `${data.cacheStatus === 'cached' ? 'Cached ' : ''}${new Date(data.fetchedAt).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}`;
    renderExpirations(data.expirations, expiration); renderChain(); clearSelection();
    $('#market-strip').classList.remove('disabled-until-data'); setStatus(`${data.cacheStatus === 'cached' ? 'Cached' : 'Live'} market data`, 'live');
    setNotice(`${data.options.length} contracts loaded from ${data.source}. Select a contract to calculate transparent model estimates.`, 'success');
    loadFundamentals(ticker);
  } catch (error) { setStatus('Market data unavailable', 'error'); setNotice(`${error.message} No synthetic data has been substituted.`, 'error'); }
}

async function loadFundamentals(ticker) {
  try { const response = await api(`/api/fundamentals/${encodeURIComponent(ticker)}`); state.fundamentals = response.fundamentals; $('#company-name').textContent = response.fundamentals.companyName || 'Company name unavailable'; }
  catch { state.fundamentals = null; $('#company-name').textContent = 'Fundamentals unavailable'; }
}

function renderExpirations(expirations, activeEpoch) {
  const select = $('#expiration-select'); const current = activeEpoch || expirations[0]?.epoch;
  select.innerHTML = expirations.map((item) => `<option value="${item.epoch}" ${String(item.epoch) === String(current) ? 'selected' : ''}>${item.date} · ${dte(item.date)} DTE</option>`).join(''); select.disabled = false;
}

function renderChain() {
  const tbody = $('#chain-table tbody'); if (!state.chain) return;
  const filterText = $('#strike-filter').value.trim();
  const filter = filterText === '' ? null : Number(filterText);
  let contracts = state.chain.options.filter((option) => option.type === state.optionType && (filter === null || !Number.isFinite(filter) || option.strike === filter));
  const { key, ascending } = state.sort;
  contracts = [...contracts].sort((a,b) => { const av = a[key] ?? -Infinity; const bv = b[key] ?? -Infinity; return (av > bv ? 1 : av < bv ? -1 : 0) * (ascending ? 1 : -1); });
  $('#chain-count').textContent = `${contracts.length} ${state.optionType} contracts`;
  if (!contracts.length) { tbody.innerHTML = '<tr class="empty-row"><td colspan="10">No listed contracts match this filter.</td></tr>'; return; }
  tbody.innerHTML = contracts.map((option) => {
    const mid = option.mid; const isSelected = option.contractSymbol === state.selected?.contractSymbol;
    const delta = approximateDelta(option);
    return `<tr class="contract-row ${isSelected ? 'selected' : ''}" data-contract="${escapeHtml(option.contractSymbol)}"><td><strong>${fmtMoney(option.strike)}</strong></td><td>${fmtMoney(option.bid)}</td><td>${fmtMoney(option.ask)}</td><td>${fmtMoney(mid)}</td><td>${fmtMoney(option.last)}</td><td>${fmtCompact(option.volume)}</td><td>${fmtCompact(option.openInterest)}</td><td>${fmtPct(option.impliedVolatility)}</td><td>${delta}</td><td>${option.quoteTimestamp ? new Date(option.quoteTimestamp).toLocaleDateString() : '—'}</td></tr>`;
  }).join('');
}

function approximateDelta(option) {
  if (!Number.isFinite(option.impliedVolatility) || !state.chain?.underlying?.price) return '—';
  // Client deliberately only displays a quick table approximation; authoritative Greeks are server calculated after selection.
  const s = state.chain.underlying.price, k = option.strike, t = Math.max(dte(option.expiration), 1) / 365, v = option.impliedVolatility;
  const d1 = (Math.log(s / k) + (.0425 + .5 * v * v) * t) / (v * Math.sqrt(t));
  const cdf = (x) => .5 * (1 + erf(Math.abs(x) / Math.sqrt(2)) * Math.sign(x));
  return fmtNumber(option.type === 'call' ? cdf(d1) : cdf(d1) - 1, 2);
}
function erf(x) { const t = 1/(1+.3275911*x); return 1-(((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t)*Math.exp(-x*x); }

function selectOption(symbol) {
  state.selected = state.chain.options.find((option) => option.contractSymbol === symbol); if (!state.selected) return;
  renderChain(); const option = state.selected; const market = option.mid ?? option.last;
  $('#selected-name').textContent = optionLabel(option); $('#option-badge').textContent = option.type === 'call' ? 'CALL' : 'PUT'; $('#option-badge').className = 'pill blue';
  $('#selected-details').className = 'key-grid'; $('#selected-details').innerHTML = [
    renderValue('Bid / Ask', `${fmtMoney(option.bid)} / ${fmtMoney(option.ask)}`), renderValue('Mid price', fmtMoney(option.mid)),
    renderValue('Last trade', fmtMoney(option.last)), renderValue('Expiration', `${option.expiration} · ${dte(option.expiration)} DTE`),
    renderValue('Volume / OI', `${fmtCompact(option.volume)} / ${fmtCompact(option.openInterest)}`), renderValue('Implied vol.', fmtPct(option.impliedVolatility)),
  ].join(''); $('#analyze-button').disabled = false; $('#analyze-button').textContent = `Analyze ${option.type === 'call' ? 'call' : 'put'} →`;
  if (!Number.isFinite(market)) setNotice('This contract has no usable mid or last price. Models can be calculated, but a market comparison will be unavailable.', 'info');
}
function clearSelection() { $('#selected-name').textContent = 'No option selected'; $('#option-badge').textContent = 'Awaiting data'; $('#option-badge').className = 'pill neutral'; $('#selected-details').className = 'key-grid muted-empty'; $('#selected-details').textContent = 'Select a row in the option chain to see its quote, liquidity, and valuation inputs.'; $('#analyze-button').disabled = true; }

async function analyze() {
  if (!state.selected || !state.chain) return;
  setNotice(`Calculating model estimates for ${optionLabel(state.selected)} using the selected chain quote.`, 'info'); $('#analyze-button').disabled = true;
  try {
    const result = await api('/api/analysis', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ option: state.selected, underlying: state.chain.underlying, quoteTimestamp: state.chain.fetchedAt }) });
    state.analysis = result; renderAnalysis(result); $('#analysis-section').classList.remove('hidden'); $('#analysis-section').scrollIntoView({ behavior:'smooth', block:'start' });
    setNotice('Analysis complete. Review the assumptions, liquidity warnings, and limitations before interpreting the comparison.', 'success');
  } catch (error) { setNotice(`${error.message} The contract was not analyzed with fallback values.`, 'error'); }
  finally { $('#analyze-button').disabled = false; }
}

function renderAnalysis(a) {
  const m = a.market, miss = a.mispricing, c = a.confidence; const className = miss.classification.includes('Under') ? 'good' : miss.classification.includes('Over') ? 'bad' : 'neutral';
  $('#analysis-timestamp').textContent = `Calculated ${new Date(a.generatedAt).toLocaleString()} · ${a.dataQuality.source}`;
  $('#classification').textContent = miss.classification; $('#classification').style.color = className === 'bad' ? 'var(--red)' : className === 'neutral' ? 'var(--gold)' : 'var(--teal)';
  $('#classification-copy').textContent = Number.isFinite(miss.percentage) ? `Consensus is ${fmtPct(Math.abs(miss.percentage))} ${miss.percentage >= 0 ? 'above' : 'below'} the displayed market price.` : miss.reason;
  $('#market-price').textContent = fmtMoney(m.marketPrice); $('#price-method').textContent = m.marketPrice === null ? 'No usable quote' : `Uses ${m.priceMethod}`;
  $('#fair-value').textContent = fmtMoney(a.consensus.estimatedValue); $('#model-range').textContent = `Model range ${fmtMoney(a.consensus.low)}–${fmtMoney(a.consensus.high)}`;
  $('#mispricing').textContent = fmtPct(miss.percentage); $('#mispricing-amount').textContent = `Difference ${fmtMoney(miss.absolute)}`;
  $('#confidence-score').textContent = c.score; $('#confidence-meter').style.width = `${c.score}%`;
  $('#confidence-note').textContent = c.score >= 70 ? 'Solid evidence, with stated caveats' : c.score >= 45 ? 'Moderate evidence; inspect caveats' : 'Limited reliability; verify inputs';
  $('#model-list').innerHTML = a.models.map((model) => `<div class="model-line"><span>${escapeHtml(model.name)}<small>${escapeHtml(model.note)}</small></span><strong>${fmtMoney(model.value)}</strong></div>`).join('');
  const l = a.liquidity; $('#liquidity-pill').textContent = l.classification; $('#liquidity-pill').className = `pill ${l.classification.includes('High') ? 'good' : l.classification.includes('Low') ? 'bad' : 'neutral'}`;
  $('#liquidity-grid').innerHTML = [renderValue('BID / ASK SPREAD', fmtMoney(l.spread)), renderValue('SPREAD / MID', fmtPct(l.spreadPct)), renderValue('VOLUME', fmtCompact(l.volume)), renderValue('OPEN INTEREST', fmtCompact(l.openInterest)), renderValue('VOLUME / OI', fmtNumber(l.volumeToOi, 2)), renderValue('QUOTE', a.option.quoteTimestamp ? new Date(a.option.quoteTimestamp).toLocaleDateString() : 'Not supplied')].join('');
  $('#liquidity-warnings').innerHTML = l.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('');
  const hv = a.historicalVolatility; $('#volatility-grid').innerHTML = [renderValue('CHAIN IV', fmtPct(a.assumptions.volatility)), ...[20,30,60,90].map((n) => renderValue(`${n}-DAY REALIZED`, fmtPct(hv[n])))].join('');
  $('#iv-premium').textContent = a.ivPremiumVs90Day === null ? '90D history unavailable' : `IV ${a.ivPremiumVs90Day >= 0 ? '+' : ''}${fmtPct(a.ivPremiumVs90Day)} vs 90D`;
  $('#iv-premium').className = `pill ${a.ivPremiumVs90Day !== null && Math.abs(a.ivPremiumVs90Day) < .1 ? 'good' : 'neutral'}`;
  renderGreeks(a.greeks); renderProbability(a); renderScenarios(a); renderAssumptions(a); renderFundamentals(a); renderSummary(a); $('#global-warnings').innerHTML = a.warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('');
}

function renderGreeks(g) {
  const data = [ ['Delta',g.delta,'Approx. option-price change for a $1 stock move'], ['Gamma',g.gamma,'How quickly delta can change'], ['Theta',g.theta,'Estimated daily time decay'], ['Vega',g.vega,'Change per 1-point IV move'], ['Rho',g.rho,'Change per 1-point rate move'] ];
  $('#greeks-grid').innerHTML = data.map(([name,value,explanation]) => `<div class="greek"><strong>${fmtNumber(value, 3)}</strong><span>${name}<br/>${explanation}</span></div>`).join('');
}
function renderProbability(a) {
  const p = a.probability; $('#probability-itm').textContent = `${fmtPct(p.probabilityItm)} ITM probability`; $('#probability-grid').innerHTML = [renderValue('BREAK-EVEN',fmtMoney(p.breakEven)),renderValue('EXPECTED MOVE',`±${fmtMoney(p.expectedMove)}`),renderValue('TO STRIKE',fmtPct(p.distanceToStrike)),renderValue('MAX LOSS',fmtMoney(p.maxLoss))].join(''); renderPayoffChart(a);
}
function renderPayoffChart(a) {
  const svg = $('#payoff-chart'); const { spot, strike, type } = a.assumptions; const premium = a.market.marketPrice ?? 0; const min = Math.max(0, Math.min(spot,strike)*.62), max = Math.max(spot,strike)*1.38; const width=540,height=230,left=38,right=18,top=20,bottom=32; const x=(value)=>left+(value-min)/(max-min)*(width-left-right); const pnl=(price)=>type==='call'?Math.max(price-strike,0)-premium:Math.max(strike-price,0)-premium; const vals=Array.from({length:41},(_,i)=>min+(max-min)*i/40); const range=Math.max(...vals.map(v=>Math.abs(pnl(v))),premium,1); const y=(value)=>top+(range-value)/(range*2)*(height-top-bottom); const line=vals.map((v,i)=>`${i?'L':'M'}${x(v).toFixed(1)},${y(pnl(v)).toFixed(1)}`).join(' '); const be = a.probability.breakEven;
  svg.innerHTML = `<line x1="${left}" x2="${width-right}" y1="${y(0)}" y2="${y(0)}" stroke="#b5c2c9"/><line x1="${x(spot)}" x2="${x(spot)}" y1="${top}" y2="${height-bottom}" stroke="#2783b7" stroke-dasharray="4 4"/><line x1="${x(strike)}" x2="${x(strike)}" y1="${top}" y2="${height-bottom}" stroke="#d29a38" stroke-dasharray="3 3"/><path d="${line}" fill="none" stroke="#1c897a" stroke-width="3"/><circle cx="${x(be)}" cy="${y(0)}" r="4" fill="#1c897a"/><text x="${x(spot)}" y="${height-10}" text-anchor="middle" fill="#357094" font-size="10">Current ${fmtMoney(spot)}</text><text x="${x(strike)}" y="${top+10}" text-anchor="middle" fill="#a56c19" font-size="10">Strike</text><text x="${x(be)}" y="${y(0)-8}" text-anchor="middle" fill="#167467" font-size="10">Break-even</text><text x="5" y="${y(0)+3}" fill="#829099" font-size="9">0</text>`;
}
function renderScenarios(a) {
  const slider = $('#days-slider'); slider.max = Math.max(1, a.option.daysToExpiration); slider.value = Math.min(30, a.option.daysToExpiration || 1); $('#days-output').textContent = `${slider.value} days`;
  $('#scenario-table').innerHTML = a.scenarios.map((s) => `<tr><td><strong>${s.name}</strong></td><td>${fmtMoney(s.input.spot)}</td><td>${fmtPct(s.input.volatility)}</td><td>${s.days} days</td><td>${fmtMoney(s.theoreticalValue)}</td><td class="${s.potentialPnl >= 0 ? 'cell-good' : 'cell-warn'}">${s.potentialPnl === null ? '—' : `${s.potentialPnl >= 0 ? '+' : ''}${fmtMoney(s.potentialPnl)}`}</td></tr>`).join(''); updateLiveScenario();
}
function blackScholes(input) { const {spot,strike,time,rate,volatility,dividendYield,type}=input; if(time<=0||volatility<=0)return type==='call'?Math.max(spot-strike,0):Math.max(strike-spot,0); const n=(x)=>.5*(1+erf(Math.abs(x)/Math.sqrt(2))*Math.sign(x)); const d1=(Math.log(spot/strike)+(rate-dividendYield+.5*volatility**2)*time)/(volatility*Math.sqrt(time)),d2=d1-volatility*Math.sqrt(time); return type==='call'?spot*Math.exp(-dividendYield*time)*n(d1)-strike*Math.exp(-rate*time)*n(d2):strike*Math.exp(-rate*time)*n(-d2)-spot*Math.exp(-dividendYield*time)*n(-d1); }
function updateLiveScenario() { const a=state.analysis;if(!a)return; const move=Number($('#spot-change').value)/100, volMove=Number($('#vol-change').value)/100, days=Number($('#days-slider').value); $('#spot-change-output').textContent=`${move>=0?'+':''}${(move*100).toFixed(0)}%`;$('#vol-change-output').textContent=`${volMove>=0?'+':''}${(volMove*100).toFixed(0)} pts`;$('#days-output').textContent=`${days} days`; const input={...a.assumptions,spot:a.assumptions.spot*(1+move),volatility:Math.max(.001,a.assumptions.volatility+volMove),time:days/365}; const value=blackScholes(input), pnl=a.market.marketPrice===null?null:value-a.market.marketPrice; $('#live-scenario').innerHTML=`With a <strong>${fmtPct(move)}</strong> stock move, <strong>${volMove>=0?'+':''}${(volMove*100).toFixed(0)} volatility points</strong>, and <strong>${days} days</strong> remaining: estimated Black–Scholes value <strong>${fmtMoney(value)}</strong>${pnl===null?'':`, or <strong>${pnl>=0?'+':''}${fmtMoney(pnl)}</strong> versus the current displayed market price`}.`;
}
function renderAssumptions(a) { const d = a.assumptions; const entries=[['Underlying price',fmtMoney(d.spot),d.sources.spot],['Strike',fmtMoney(d.strike),'Selected option contract'],['Time to expiry',`${(d.time*365).toFixed(0)} days`, 'Calendar-day count convention'],['Volatility',fmtPct(d.volatility),d.sources.volatility],['Risk-free rate',fmtPct(d.rate),d.sources.rate],['Dividend yield',fmtPct(d.dividendYield),d.sources.dividendYield]]; $('#assumption-list').innerHTML=entries.map(([name,value,source])=>`<div class="assumption"><span>${name}</span><strong>${value}</strong><small>${source}</small></div>`).join(''); }
function renderFundamentals(a) { const f=state.fundamentals; const event = f?.events?.nextEarningsDate; $('#event-pill').textContent=a.eventRisk?'Event before expiry':event?`Earnings ${event}`:'Events unavailable'; $('#event-pill').className=`pill ${a.eventRisk?'bad':'neutral'}`; if(!f){$('#fundamentals-list').innerHTML='<p class="empty-copy">Provider fundamental data is unavailable. It is not replaced with estimates.</p>';return;} const metrics=[['MARKET CAP',fmtCompact(f.valuation.marketCap)],['P/E',fmtNumber(f.valuation.pe,1)],['FORWARD P/E',fmtNumber(f.valuation.forwardPe,1)],['EV / EBITDA',fmtNumber(f.valuation.evToEbitda,1)],['FREE CASH FLOW',fmtCompact(f.financialPosition.freeCashflow)],['DEBT',fmtCompact(f.financialPosition.debt)],['OPERATING MARGIN',fmtPct(f.profitability.operatingMargin)],['RETURN ON EQUITY',fmtPct(f.profitability.roe)],['NEXT EARNINGS',f.events.nextEarningsDate||'—'],['EX-DIVIDEND',f.events.exDividendDate||'—']]; $('#fundamentals-list').innerHTML=metrics.map(([label,value])=>`<div><span>${label}</span><strong>${value}</strong></div>`).join(''); }
function renderSummary(a) { const m=a.mispricing,c=a.confidence; const direction=m.classification.toLowerCase(); const positives=c.positive.length?c.positive:['The available evidence is limited.']; const cautions=c.caution.length?c.caution:['Model estimates still depend on their stated assumptions.']; $('#summary-text').innerHTML=`<p>This ${a.option.type} appears <strong>${direction}</strong> relative to the two-model consensus. The market quote is ${fmtMoney(a.market.marketPrice)} and the estimated value is ${fmtMoney(a.consensus.estimatedValue)}. Estimate confidence is <strong>${c.score}/100</strong>.</p><h3>Why this comparison may be useful</h3><ul>${positives.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul><h3>Main reasons it could mislead</h3><ul>${cautions.map(x=>`<li>${escapeHtml(x)}</li>`).join('')}</ul>`; }

$('#search-form').addEventListener('submit',(event)=>{event.preventDefault();loadChain();}); $('#expiration-select').addEventListener('change',(event)=>loadChain(event.target.value)); $('#strike-filter').addEventListener('input',renderChain); $('#chain-table').addEventListener('click',(event)=>{const row=event.target.closest('[data-contract]');if(row)selectOption(row.dataset.contract);}); $('#analyze-button').addEventListener('click',analyze); $$('.seg').forEach(button=>button.addEventListener('click',()=>{state.optionType=button.dataset.type;$$('.seg').forEach(b=>b.classList.toggle('active',b===button));renderChain();})); $$('#chain-table th[data-sort]').forEach(th=>th.addEventListener('click',()=>{const key=th.dataset.sort;state.sort={key,ascending:state.sort.key===key?!state.sort.ascending:true};renderChain();})); ['spot-change','vol-change','days-slider'].forEach(id=>$('#'+id).addEventListener('input',updateLiveScenario));
