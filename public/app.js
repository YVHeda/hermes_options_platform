import { approximateDelta } from './pricing.js';
import { cell, daysLabel, decimal, escapeHtml, hasZone, longDate, money, percent, quantity, remainingDays, sourceTime } from './format.js';
import { contractName, drawPayoff, renderAnalysis, renderCompany, renderPriceLine, resetTime, updateLiveScenario } from './render.js';

const state = {
  ticker: null, chain: null, loadedEpoch: null, loadingChain: false,
  optionType: 'call', sort: { key: 'strike', ascending: true },
  selected: null, analysis: null, fundamentals: null, fundamentalsPending: false,
};
// Each counter names the newest request of its kind. A response whose id is no longer current is ignored.
const requests = { chain: 0, fundamentals: 0, analysis: 0 };
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const show = (selector, visible) => $(selector).classList.toggle('hidden', !visible);
const singleColumn = window.matchMedia('(max-width: 1099px)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function setNotice(message = '', type = 'info') {
  const element = $('#notice');
  element.textContent = message;
  element.className = `notice ${type}${message ? '' : ' hidden'}`;
}

/** Provider messages do not always end with a full stop. */
const sentence = (text) => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

async function loadChain(ticker, expiration) {
  if (!ticker) { setNotice('Enter a ticker, such as AAPL, then load its options.', 'error'); $('#ticker').focus(); return; }
  const requestId = ++requests.chain;
  requests.analysis += 1;
  state.loadingChain = true;
  setBusy(false);
  $('#chain').setAttribute('aria-busy', 'true');
  setNotice(`Loading ${ticker} options…`);
  try {
    const data = await api(`/api/options/${encodeURIComponent(ticker)}${expiration ? `?expiration=${encodeURIComponent(expiration)}` : ''}`);
    if (requestId !== requests.chain) return;
    if (!data.underlying || !Array.isArray(data.options) || !Array.isArray(data.expirations)) throw new Error('The options response was incomplete.');
    state.loadingChain = false;
    state.ticker = data.underlying.ticker || ticker;
    state.chain = data;
    state.selected = null;
    state.analysis = null;
    state.loadedEpoch = data.selectedEpoch ?? expiration ?? data.expirations[0]?.epoch ?? null;
    show('#welcome', false);
    show('#workspace', true);
    showAnswer(false);
    renderInstrument(data);
    renderChain();
    scrollToSpot();
    setNotice();
    loadFundamentals(state.ticker);
  } catch (error) {
    if (requestId !== requests.chain) return;
    state.loadingChain = false;
    let kept = '';
    if (state.chain) {
      $('#expiration-select').value = String(state.loadedEpoch);
      const date = state.chain.expirations.find((item) => String(item.epoch) === String(state.loadedEpoch))?.date;
      kept = ` The page still shows ${state.ticker}${date ? ` options expiring ${longDate(date)}` : ''}.`;
      if (!state.analysis) { state.selected = null; markSelected(); showAnswer(false); }
    }
    setNotice(`Could not load ${ticker}. ${sentence(error.message)} Check the symbol and your connection, then try again.${kept}`, 'error');
  } finally {
    if (requestId === requests.chain) $('#chain').removeAttribute('aria-busy');
  }
}

function renderInstrument(chain) {
  $('#underlying-symbol').textContent = state.ticker;
  $('#underlying-price').textContent = money(chain.underlying.price);
  $('#expiration-select').innerHTML = chain.expirations
    .map((item) => `<option value="${escapeHtml(item.epoch)}" ${String(item.epoch) === String(state.loadedEpoch) ? 'selected' : ''}>${escapeHtml(longDate(item.date))} (${daysLabel(item)})</option>`).join('');
  const stamp = String(chain.sourceTimestamp || '').trim();
  const zone = stamp && !hasZone(stamp) ? ' (time zone not stated)' : '';
  $('#data-status').textContent = `Delayed quotes, as of ${sourceTime(stamp)}${zone}`;
  const fetched = new Date(chain.fetchedAt);
  const excluded = chain.excludedAdjustedContracts > 0 ? ` ${chain.excludedAdjustedContracts} non-standard contracts were left out.` : '';
  $('#chain-time').textContent = `Source: ${chain.source}${Number.isFinite(fetched.getTime()) ? `, retrieved ${fetched.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}.${excluded}`;
}

async function loadFundamentals(ticker) {
  const requestId = ++requests.fundamentals;
  state.fundamentals = null;
  state.fundamentalsPending = true;
  $('#company-name').textContent = 'Loading company name…';
  let fundamentals = null;
  try { fundamentals = (await api(`/api/fundamentals/${encodeURIComponent(ticker)}`)).fundamentals ?? null; } catch { /* Shown as unavailable below. */ }
  if (requestId !== requests.fundamentals) return;
  state.fundamentals = fundamentals;
  state.fundamentalsPending = false;
  $('#company-name').textContent = fundamentals?.companyName || 'Company name unavailable';
  if (state.analysis) renderCompany(state.analysis, fundamentals, false);
}

const deltaOf = (option) => approximateDelta(option, state.chain?.underlying?.price, remainingDays(option));
const rootOf = (option) => String(option.contractSymbol ?? '').match(/^(.*?)\d{6}[CP]\d{8}$/)?.[1]?.trim() ?? '';

function sortedContracts() {
  const filter = $('#strike-filter').value.trim().replace(/[$,]/g, '');
  const { key, ascending } = state.sort;
  return state.chain.options
    .filter((option) => option.type === state.optionType && String(option.strike).startsWith(filter))
    .map((option) => ({ option, value: key === 'delta' ? deltaOf(option) : option[key] }))
    .sort((a, b) => {
      const aMissing = !Number.isFinite(a.value);
      const bMissing = !Number.isFinite(b.value);
      if (aMissing || bMissing) return aMissing - bMissing; // Missing values stay last in both directions.
      return (a.value - b.value) * (ascending ? 1 : -1);
    })
    .map(({ option }) => option);
}

function renderChain() {
  if (!state.chain) return;
  const contracts = sortedContracts();
  const spot = state.chain.underlying.price;
  const { key, ascending } = state.sort;
  const plural = state.optionType === 'call' ? 'calls' : 'puts';
  $('#chain-count').textContent = `${contracts.length} ${plural}. Click a row to analyze it.`;
  const body = $('#chain-table tbody');
  if (!contracts.length) {
    body.innerHTML = `<tr><td colspan="7" class="no-match">${$('#strike-filter').value.trim() ? 'No strike starts with that number. Clear the box to see every strike.' : `No ${plural} are listed for this date.`}</td></tr>`;
    return;
  }
  // Index chains can list two series at the same strike, so name the series when there is more than one.
  const severalSeries = new Set(state.chain.options.map(rootOf)).size > 1;
  let dividerPlaced = key !== 'strike' || !Number.isFinite(spot);
  const divider = `<tr class="spot"><td colspan="7"><span>${escapeHtml(state.ticker)} is at ${money(spot)}</span></td></tr>`;
  const rows = contracts.map((option) => {
    let before = '';
    if (!dividerPlaced && (ascending ? option.strike >= spot : option.strike <= spot)) { before = divider; dividerPlaced = true; }
    const inTheMoney = Number.isFinite(spot) && (option.type === 'call' ? option.strike < spot : option.strike > spot);
    return `${before}<tr class="contract${inTheMoney ? ' itm' : ''}" data-contract="${escapeHtml(option.contractSymbol)}">
      <th scope="row"><button type="button" tabindex="-1" aria-label="Analyze ${escapeHtml(contractName(option))}">${option.strike.toLocaleString('en-US')}</button>${severalSeries ? `<small>${escapeHtml(rootOf(option))}</small>` : ''}</th>
      <td>${cell(option.bid, money)}</td><td>${cell(option.ask, money)}</td><td>${cell(deltaOf(option), decimal)}</td>
      <td>${cell(option.impliedVolatility, percent)}</td><td>${cell(option.volume, quantity)}</td><td>${cell(option.openInterest, quantity)}</td></tr>`;
  }).join('');
  body.innerHTML = rows + (dividerPlaced ? '' : divider);
  markSelected();
}

/** One row is in the tab order at a time; arrow keys move between rows. */
function markSelected() {
  const rows = $$('#chain-table .contract');
  const selected = rows.find((row) => row.dataset.contract === state.selected?.contractSymbol);
  rows.forEach((row) => {
    row.classList.toggle('selected', row === selected);
    if (row === selected) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
    row.querySelector('button').tabIndex = -1;
  });
  const entry = (selected ?? $('#chain-table .spot')?.nextElementSibling ?? rows[0])?.querySelector('button');
  if (entry) entry.tabIndex = 0;
}

function scrollToSpot() {
  const box = $('#chain-scroll');
  const divider = $('#chain-table .spot');
  if (divider) box.scrollTop = divider.offsetTop - box.clientHeight / 2;
}

function showAnswer(visible) { show('#answer-body', visible); show('#answer-empty', !visible); }
function setBusy(busy) { if (busy) $('#answer').setAttribute('aria-busy', 'true'); else $('#answer').removeAttribute('aria-busy'); }

async function analyze(contractSymbol) {
  const option = state.chain?.options.find((item) => item.contractSymbol === contractSymbol);
  if (!option || state.loadingChain) return;
  const requestId = ++requests.analysis;
  state.selected = option;
  markSelected();
  setBusy(true);
  // The previous answer stays, dimmed and under its own heading, until the new one arrives.
  setNotice(`Calculating ${contractName(option)}…`);
  try {
    const result = await api('/api/analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ option, underlying: state.chain.underlying, quoteTimestamp: state.chain.sourceTimestamp ?? null }),
    });
    if (requestId !== requests.analysis) return;
    state.analysis = result;
    showAnswer(true);
    renderAnalysis(result, state.fundamentals, state.fundamentalsPending);
    setNotice();
    if (singleColumn.matches) {
      $('#answer').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
      $('#answer-title').focus({ preventScroll: true });
    }
  } catch (error) {
    if (requestId !== requests.analysis) return;
    state.analysis = null;
    showAnswer(false);
    setNotice(`Could not analyze ${contractName(option)}. ${sentence(error.message)}`, 'error');
  } finally {
    if (requestId === requests.analysis) setBusy(false);
  }
}

$('#search-form').addEventListener('submit', (event) => { event.preventDefault(); loadChain($('#ticker').value.trim().toUpperCase()); });
$$('[data-example]').forEach((button) => button.addEventListener('click', () => { $('#ticker').value = button.dataset.example; loadChain(button.dataset.example); }));
$('#expiration-select').addEventListener('change', (event) => loadChain(state.ticker, event.target.value));
$('#strike-filter').addEventListener('input', renderChain);
$$('[data-type]').forEach((button) => button.addEventListener('click', () => {
  state.optionType = button.dataset.type;
  $$('[data-type]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
  renderChain();
  scrollToSpot();
}));
$$('#chain-table th[data-sort]').forEach((header) => header.addEventListener('click', () => {
  const key = header.dataset.sort;
  state.sort = { key, ascending: state.sort.key === key ? !state.sort.ascending : true };
  $$('#chain-table th[data-sort]').forEach((item) => item.removeAttribute('aria-sort'));
  header.setAttribute('aria-sort', state.sort.ascending ? 'ascending' : 'descending');
  renderChain();
  if (key === 'strike') scrollToSpot(); else $('#chain-scroll').scrollTop = 0;
}));
$('#chain-table tbody').addEventListener('click', (event) => {
  const row = event.target.closest('[data-contract]');
  if (row) analyze(row.dataset.contract);
});
$('#chain-table tbody').addEventListener('keydown', (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const buttons = $$('#chain-table .contract button');
  const next = buttons[buttons.indexOf(event.target) + step];
  event.preventDefault();
  if (!next) return;
  buttons.forEach((button) => { button.tabIndex = button === next ? 0 : -1; });
  next.focus();
});
['#spot-change', '#vol-change', '#days-slider'].forEach((id) => $(id).addEventListener('input', () => updateLiveScenario(state.analysis)));
$('#reset-scenario').addEventListener('click', () => {
  $('#spot-change').value = 0;
  $('#vol-change').value = 0;
  if (state.analysis) resetTime(state.analysis);
  updateLiveScenario(state.analysis);
});
$('#payoff-price').addEventListener('input', () => drawPayoff(state.analysis));
$('#payoff-chart').addEventListener('pointermove', (event) => {
  const svg = event.currentTarget;
  const bounds = svg.getBoundingClientRect();
  const left = Number(svg.dataset.left);
  const share = (event.clientX - bounds.left - left) / (bounds.width - left - Number(svg.dataset.right));
  const slider = $('#payoff-price');
  slider.value = Number(slider.min) + Math.min(1, Math.max(0, share)) * (Number(slider.max) - Number(slider.min));
  drawPayoff(state.analysis);
});
let plotWidth = 0;
new ResizeObserver(([entry]) => {
  if (entry.contentRect.width && entry.contentRect.width !== plotWidth) { plotWidth = entry.contentRect.width; drawPayoff(state.analysis); }
}).observe($('#payoff-plot'));

renderPriceLine($('#example-line'), 6.2, 5.1);
$('#ticker').focus();
