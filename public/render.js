import { americanTree, blackScholes, payoff } from './pricing.js';
import {
  UNAVAILABLE, decimal, duration, escapeHtml, longDate, money, perContract, percent, quantity,
  signedMoney, signedPercent, signedPoints, sourceDate, sourceTime,
} from './format.js';

const $ = (selector) => document.querySelector(selector);
const known = Number.isFinite;
const setText = (selector, text) => { $(selector).textContent = text; };
const listItems = (items) => items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
const fact = (term, value, note = '') => `<div><dt>${term}</dt><dd>${value}${note ? `<small>${note}</small>` : ''}</dd></div>`;
const strikeText = (strike) => money(strike).replace(/\.00$/, '');

/** Server warnings that apply to every contract. Anything else is shown beside the verdict. */
const GENERAL_WARNINGS = new Set([
  'Theoretical values are model-dependent estimates, not predictions or trade recommendations.',
  'Implied volatility is not a forecast of realized volatility.',
]);

const isEuropean = (a) => a.option.exerciseStyle === 'european';
const modelName = (a) => (isEuropean(a) ? 'Black–Scholes' : 'binomial tree');
export const contractName = (option) => `${option.ticker} ${strikeText(option.strike)} ${option.type}, ${longDate(option.expiration)}`;

/** Round tick step that gives about four intervals. */
function niceStep(span, count = 4) {
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].find((factor) => factor * power >= rough) * power;
}
function ticks(min, max, count) {
  const step = niceStep(max - min, count);
  const list = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-6; value += step) list.push(Math.abs(value) < step * 1e-6 ? 0 : value);
  return { list, step };
}
const tickText = (value, step) => `${value < 0 ? '\u2212' : ''}$${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(step) ? 0 : 2, maximumFractionDigits: 2 })}`;

/**
 * The market price and the estimate on one dollar scale. It starts at $0 so the gap is drawn in proportion.
 * The estimate is labelled above the line and the market price below it, so the labels cannot collide.
 */
export function renderPriceLine(element, market, estimate) {
  const values = [market, estimate].filter(known);
  element.classList.toggle('hidden', !values.length);
  if (!values.length) { element.innerHTML = ''; return; }
  const top = Math.max(...values, 0.01) * 1.18;
  const at = (value) => (Math.max(value, 0) / top) * 100;
  const { list, step } = ticks(0, top, 4);
  const side = (value) => (at(value) > 62 ? 'end' : at(value) < 30 ? 'start' : 'middle');
  const mark = (kind, label, value) => (known(value)
    ? `<div class="mark ${kind} ${side(value)}" style="left:${at(value)}%"><i></i><span>${label} <strong>${money(value)}</strong></span></div>`
    : '');
  const gap = values.length === 2
    ? `<div class="gap" style="left:${at(Math.min(...values))}%;width:${Math.abs(at(market) - at(estimate))}%"></div>` : '';
  element.innerHTML = `<div class="track">${gap}${mark('estimate', 'Estimate', estimate)}${mark('market', 'Market price', market)}</div>`
    + `<div class="scale" aria-hidden="true">${list.map((value) => `<span style="left:${at(value)}%">${tickText(value, step)}</span>`).join('')}</div>`;
}

function renderVerdict(a) {
  const { marketPrice, lastTradeStale, priceMethod } = a.market;
  const estimate = a.consensus.estimatedValue;
  const { percentage, thresholds, reason } = a.mispricing;
  setText('#answer-title', contractName(a.option));
  let headline;
  let detail;
  if (!known(percentage)) {
    headline = !known(marketPrice) ? 'There is no usable market price to compare.' : 'There is no estimate to compare with the market price.';
    detail = !known(marketPrice)
      ? `${lastTradeStale ? 'The last trade was rejected because it is too old or outside the current quote.' : 'No usable quote was supplied.'}${known(estimate) ? ` The estimate is ${money(estimate)} per share.` : ''}`
      : reason;
  } else {
    const gap = marketPrice - estimate;
    const size = percent(Math.abs(percentage));
    const limit = percent(percentage < 0 ? Math.abs(thresholds.overvaluedThreshold) : thresholds.undervaluedThreshold, 0);
    const meaningful = percentage >= thresholds.undervaluedThreshold || percentage <= thresholds.overvaluedThreshold;
    const same = Math.abs(gap) < 0.005;
    headline = same ? 'The market price matches the estimate.'
      : `The market price is ${meaningful ? '' : 'close to the estimate, '}${money(Math.abs(gap))} ${gap > 0 ? 'above' : 'below'}${meaningful ? ' the estimate' : ' it'}.`;
    const basis = priceMethod === 'last trade' ? 'last trade' : 'midpoint between bid and ask';
    detail = `${same ? '' : `That gap is ${size} of the market price. `}${meaningful
      ? `At ${limit} or more, it counts as potentially ${gap > 0 ? 'overvalued' : 'undervalued'}.`
      : `Below ${limit}, it counts as fairly priced.`} The market price is the ${basis}. Prices are per share; one contract covers 100.${a.option.bid === 0 ? ' Nobody is bidding for this contract right now, so you may not be able to sell it at that price.' : ''}`;
  }
  setText('#verdict-headline', headline);
  setText('#verdict-detail', detail);
  renderPriceLine($('#price-line'), marketPrice, estimate);

  const { score, positive, caution } = a.confidence;
  setText('#confidence-score', score);
  $('#confidence-meter').style.width = `${score}%`;
  setText('#confidence-note', `This rates the data behind the estimate, not your chance of profit. ${score >= 70 ? 'The data is solid, with the caveats below.' : score >= 45 ? 'The data is mixed, so read the caveats.' : 'The data is weak, so verify it elsewhere.'}`);
  $('#reasons-for').innerHTML = listItems(positive.length ? positive : ['Nothing stands out.']);
  $('#reasons-against').innerHTML = listItems(caution.length ? caution : ['Nothing specific to this contract.']);

  const specific = a.warnings.filter((warning) => !GENERAL_WARNINGS.has(warning));
  $('#contract-warnings').classList.toggle('hidden', !specific.length);
  $('#contract-warnings ul').innerHTML = listItems(specific);
  $('#global-warnings').innerHTML = listItems([...a.warnings.filter((warning) => GENERAL_WARNINGS.has(warning)), 'Quotes are delayed. Check a live quote before acting on any of this.']);
  setText('#analysis-timestamp', `Calculated ${new Date(a.generatedAt).toLocaleString()} from ${a.dataQuality.source}, quoted ${sourceTime(a.dataQuality.quoteTimestamp)}.`);
}

function renderPayoff(a) {
  const { probabilityItm, breakEven, expectedMove, maxLoss, maxProfit } = a.probability;
  const { ticker, type } = a.option;
  const priced = known(a.market.marketPrice);
  const most = !priced ? UNAVAILABLE : type === 'call' ? 'No fixed limit' : money(maxProfit);
  $('#payoff-facts').innerHTML = [
    fact('Most you can lose', money(maxLoss), known(maxLoss) ? `${perContract(maxLoss)} per contract` : ''),
    fact('Most you can make', most, priced && type === 'put' ? `${perContract(maxProfit)} per contract` : ''),
    fact('Break-even', money(breakEven), known(breakEven) ? `${escapeHtml(ticker)} must end ${type === 'call' ? 'above' : 'below'} this` : ''),
    fact('Chance of ending in the money', percent(probabilityItm, 0), 'Not the same as the chance of profit'),
    fact('Typical move by expiry', known(expectedMove) ? `±${money(expectedMove)}` : UNAVAILABLE, 'What the option’s volatility implies'),
  ].join('');
  $('#payoff-plot').classList.toggle('hidden', !priced);
  $('#payoff-message').classList.toggle('hidden', priced);
  if (!priced) return;
  const { spot, strike } = a.assumptions;
  const slider = $('#payoff-price');
  // Include the break-even and a wide-enough move to show both outcomes.
  const reach = Math.max(expectedMove * 2.2 || 0, Math.abs(spot - strike) * 1.4, Math.abs(breakEven - spot) * 1.4, spot * 0.08);
  slider.min = Math.max(0, spot - reach).toFixed(2);
  slider.max = (spot + reach).toFixed(2);
  slider.step = 'any';
  slider.value = spot;
  drawPayoff(a);
}

export function drawPayoff(a) {
  if (!a || !known(a.market.marketPrice)) return;
  const svg = $('#payoff-chart');
  const width = Math.max(280, svg.parentElement.clientWidth);
  const height = 260;
  const box = { left: 62, right: 14, top: 26, bottom: 34 };
  const slider = $('#payoff-price');
  const [min, max, chosen] = [Number(slider.min), Number(slider.max), Number(slider.value)];
  const { strike } = a.assumptions;
  const { breakEven } = a.probability;
  const profit = (price) => payoff(a.assumptions, price) - a.market.marketPrice;
  const xs = [min, strike, max].filter((value) => value >= min && value <= max);
  const ends = xs.map(profit);
  const low = Math.min(...ends, 0);
  const high = Math.max(...ends, a.market.marketPrice * 0.4);
  const pad = (high - low) * 0.12;
  const x = (value) => box.left + ((value - min) / (max - min)) * (width - box.left - box.right);
  const y = (value) => box.top + ((high + pad - value) / (high - low + pad * 2)) * (height - box.top - box.bottom);
  const yTicks = ticks(low - pad, high + pad, 4);
  const xTicks = ticks(min, max, width < 460 ? 3 : 5);
  const line = xs.map((value, i) => `${i ? 'L' : 'M'}${x(value).toFixed(1)},${y(profit(value)).toFixed(1)}`).join('');
  const area = `${line}L${x(max)},${y(0)}L${x(min)},${y(0)}Z`;
  const anchor = (value) => (x(value) > width - 90 ? 'end' : x(value) < box.left + 60 ? 'start' : 'middle');
  const showBreakEven = breakEven >= min && breakEven <= max;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('height', height);
  svg.innerHTML = `<clipPath id="above"><rect x="0" y="0" width="${width}" height="${y(0)}"/></clipPath><clipPath id="below"><rect x="0" y="${y(0)}" width="${width}" height="${height}"/></clipPath>
    ${yTicks.list.map((value) => `<line class="grid" x1="${box.left}" x2="${width - box.right}" y1="${y(value)}" y2="${y(value)}"/><text class="tick" x="${box.left - 8}" y="${y(value) + 4}" text-anchor="end">${tickText(value, yTicks.step)}</text>`).join('')}
    ${xTicks.list.map((value) => `<text class="tick" x="${x(value)}" y="${height - 10}" text-anchor="${anchor(value)}">${tickText(value, xTicks.step)}</text>`).join('')}
    <path class="gain-area" clip-path="url(#above)" d="${area}"/><path class="loss-area" clip-path="url(#below)" d="${area}"/>
    <line class="zero" x1="${box.left}" x2="${width - box.right}" y1="${y(0)}" y2="${y(0)}"/>
    <path class="payoff" d="${line}"/>
    ${showBreakEven ? `<circle class="dot" cx="${x(breakEven)}" cy="${y(0)}" r="5"/><text class="label" x="${x(breakEven)}" y="16" text-anchor="${anchor(breakEven)}">Break-even ${money(breakEven)}</text><line class="leader" x1="${x(breakEven)}" x2="${x(breakEven)}" y1="22" y2="${y(0) - 7}"/>` : ''}
    <line class="cursor" x1="${x(chosen)}" x2="${x(chosen)}" y1="${box.top}" y2="${height - box.bottom}"/><circle class="cursor-dot" cx="${x(chosen)}" cy="${y(profit(chosen))}" r="6"/>`;
  svg.dataset.left = box.left;
  svg.dataset.right = box.right;
  const result = profit(chosen);
  slider.setAttribute('aria-valuetext', money(chosen));
  $('#payoff-readout').innerHTML = `If ${escapeHtml(a.option.ticker)} ends at <strong>${money(chosen)}</strong>, you ${Math.abs(result) < 0.005 ? '<strong>break even</strong>' : `${result > 0 ? 'make' : 'lose'} <strong>${money(Math.abs(result))}</strong> per share, or ${perContract(result)} per contract`}.`;
}

/** The slider moves in whole days, or in 15-minute steps within two days of expiry. Its last step is the exact remaining time. */
function timeScale(a) {
  const total = Math.max(0, a.option.timeToExpirationDays);
  const unit = total > 2 ? 1 : 1 / 96;
  return { total, unit, steps: Math.ceil(total / unit) };
}
export function resetTime(a) {
  const { steps } = timeScale(a);
  const slider = $('#days-slider');
  slider.min = 0;
  slider.max = steps;
  slider.value = steps;
  slider.disabled = steps === 0;
}

function renderScenarios(a) {
  resetTime(a);
  $('#scenario-table').innerHTML = a.scenarios.map((s) => `<tr><th scope="row">${escapeHtml(s.name)}<small>${s.spotChange || s.volatilityChange ? `Price ${signedPercent(s.spotChange)}, volatility ${signedPoints(s.volatilityChange)} points` : 'Nothing changes'}</small></th><td>${money(s.input.spot)}</td><td>${percent(s.input.volatility)}</td><td>${money(s.theoreticalValue)}</td><td class="${!known(s.potentialPnl) ? '' : s.potentialPnl >= 0.005 ? 'gain' : s.potentialPnl <= -0.005 ? 'loss' : ''}">${signedMoney(s.potentialPnl)}</td></tr>`).join('');
  setText('#scenario-note', `Values are per share, with ${duration(a.option.timeToExpirationDays)} left, using the ${modelName(a)} model and the option’s own implied volatility. They can differ slightly from the market price even when nothing changes.`);
  updateLiveScenario(a);
}

export function updateLiveScenario(a) {
  if (!a) return;
  const move = Number($('#spot-change').value) / 100;
  const volatilityMove = Number($('#vol-change').value) / 100;
  const { total, unit, steps } = timeScale(a);
  const step = Number($('#days-slider').value);
  const days = step >= steps ? total : step * unit;
  setText('#spot-change-output', signedPercent(move));
  setText('#vol-change-output', `${signedPoints(volatilityMove)} points`);
  setText('#days-output', duration(days));
  $('#days-slider').setAttribute('aria-valuetext', duration(days));
  const input = {
    ...a.assumptions,
    spot: a.assumptions.spot * (1 + move),
    volatility: Math.max(0.001, a.assumptions.volatility + volatilityMove),
    time: days / 365,
  };
  const value = isEuropean(a) ? blackScholes(input) : americanTree(input);
  const change = known(a.market.marketPrice) ? value - a.market.marketPrice : null;
  const comparison = change === null ? '' : Math.abs(change) < 0.005 ? ', the same as today’s market price' : `, <strong>${money(Math.abs(change))} ${change > 0 ? 'more' : 'less'}</strong> than the market price`;
  $('#live-scenario').innerHTML = `With ${escapeHtml(a.option.ticker)} at ${money(input.spot)}, implied volatility at ${percent(input.volatility)} and ${days <= 0 ? 'no time' : duration(days)} left, this option would be worth ${value > 0 && value < 0.005 ? '' : 'about '}<strong id="live-value">${money(value)}</strong>${comparison}.`;
}

function renderQuote(a) {
  const l = a.liquidity;
  const o = a.option;
  const copy = {
    'Very High': 'Very easy to trade. The bid and ask are close together and plenty of contracts trade.',
    High: 'Easy to trade. The bid and ask are fairly close and trading is active.',
    Moderate: 'Tradable, with some cost. Expect to give up part of the gap between bid and ask.',
    Low: 'Hard to trade well. The quoted price may not be a price you can get.',
    'Very Low': 'Very hard to trade. Treat the quoted price as a rough guide at best.',
  }[l.classification] ?? '';
  $('#liquidity-copy').innerHTML = `<strong>${escapeHtml(l.classification.replace(/ (.)/, (match) => match.toLowerCase()))} liquidity.</strong> ${copy}`;
  $('#liquidity-facts').innerHTML = [
    fact('Bid', money(o.bid)), fact('Ask', money(o.ask)), fact('Midpoint', money(o.mid)),
    fact('Gap between bid and ask', money(l.spread), known(l.spreadPct) ? `${percent(l.spreadPct)} of the midpoint` : ''),
    fact('Last trade', money(o.last), escapeHtml(sourceDate(o.quoteTimestamp))),
    fact('Volume', quantity(l.volume), 'contracts this session'), fact('Open interest', quantity(l.openInterest), 'contracts outstanding'),
  ].join('');
}

function renderVolatility(a) {
  const used = a.valuationVolatility;
  const implied = a.assumptions.volatility;
  const ticker = escapeHtml(a.option.ticker);
  const rows = [
    { label: 'This option assumes', value: implied, kind: 'market' },
    ...[20, 30, 60, 90].map((days) => ({ label: `${ticker}, last ${days} trading days`, value: a.historicalVolatility[days], kind: used.lookback === days ? 'estimate' : 'other', note: used.lookback === days ? 'used for the estimate' : '' })),
  ];
  const top = Math.max(...rows.map((row) => row.value).filter(known), 0.01);
  $('#volatility-chart').innerHTML = rows.map(({ label, value, kind, note }) => `<div class="bar"><span>${label}${note ? `<small>${note}</small>` : ''}</span><span class="bar-track">${known(value) ? `<i class="${kind}" style="width:${(value / top) * 100}%"></i>` : ''}</span><strong>${percent(value)}</strong></div>`).join('');
  const difference = known(used.value) ? (implied - used.value) * 100 : null;
  setText('#volatility-copy', difference === null
    ? 'Past movement is unavailable, so there is nothing to compare the option’s implied volatility with.'
    : Math.abs(difference) < 0.5 ? 'The option assumes about as much movement as the estimate does. That leaves little gap between the two prices.'
      : `The option assumes ${difference > 0 ? 'more' : 'less'} movement than the estimate does, by ${Math.abs(difference).toFixed(1)} points. That is the main reason its price differs from the estimate.`);
}

function renderGreeks(a) {
  const g = a.greeks;
  const ticker = escapeHtml(a.option.ticker);
  const effect = (value) => (Math.abs(value) < 0.005 ? 'barely changes' : `${value > 0 ? 'gains' : 'loses'} about <strong>${money(Math.abs(value))}</strong> per share, or ${perContract(value)} per contract`);
  const rows = [
    ['Price sensitivity', 'delta', g.delta, (v) => `If ${ticker} rises $1, this option ${effect(v)}.`],
    ['Change in sensitivity', 'gamma', g.gamma, (v) => `After that $1 rise, delta moves from ${decimal(g.delta)} to about <strong>${decimal(g.delta + v)}</strong>.`],
    ['Daily time decay', 'theta', g.theta, (v) => `Each day that passes, this option ${effect(v)}.`],
    ['Volatility sensitivity', 'vega', g.vega, (v) => `If implied volatility rises 1 point, this option ${effect(v)}.`],
    ['Interest rate sensitivity', 'rho', g.rho, (v) => `If interest rates rise 1 point, this option ${effect(v)}.`],
  ];
  $('#greeks-list').innerHTML = rows.map(([name, term, value, sentence]) => `<div><dt>${name} <span class="quiet">(${term}${known(value) ? ` ${decimal(value, 3)}` : ''})</span></dt><dd>${known(value) ? sentence(value) : 'Unavailable, because no time is left on this contract.'}</dd></div>`).join('');
}

function renderMethod(a) {
  const used = a.valuationVolatility;
  setText('#model-foot', known(used.value)
    ? `The estimate is the ${modelName(a)} value, because this contract is ${isEuropean(a) ? 'European style and can only be exercised at expiry' : 'American style and can be exercised early'}. It uses ${used.lookback ? `how much ${a.option.ticker} moved over the last ${used.lookback} trading days` : 'a volatility you supplied'}, not the option’s own implied volatility. Using the option’s own figure would only repeat the market price.`
    : 'No estimate was made, because past movement is unavailable. The option’s own implied volatility is not used instead, since that would only repeat the market price.');
  $('#model-list').innerHTML = a.models.map((model) => `<tr><th scope="row">${escapeHtml(model.name)}<small>${escapeHtml(model.note)}</small></th><td>${money(model.value)}</td></tr>`).join('');
  const d = a.assumptions;
  $('#assumption-list').innerHTML = [
    [`${a.option.ticker} price`, money(d.spot), d.sources.spot],
    ['Time left', duration(d.time * 365), 'Counted to 4:00 pm New York time on the expiry date'],
    ['Volatility for the estimate', percent(used.value), used.source],
    ['Volatility for everything else', percent(d.volatility), d.sources.volatility],
    ['Interest rate', percent(d.rate, 2), d.sources.rate],
    ['Dividend yield', percent(d.dividendYield, 2), d.sources.dividendYield],
  ].map(([name, value, source]) => `<tr><th scope="row">${escapeHtml(name)}</th><td>${value}</td><td>${escapeHtml(source)}</td></tr>`).join('');
}

export function renderCompany(a, fundamentals, pending) {
  setText('#earnings-copy', {
    'before-expiry': `Earnings are due before this option expires${fundamentals?.events?.nextEarningsDate ? `, on ${longDate(fundamentals.events.nextEarningsDate)}` : ''}. Prices often jump on earnings.`,
    'after-expiry': 'The next earnings date falls after this option expires.',
  }[a.eventRiskStatus] ?? 'The next earnings date is unknown. Check it yourself, because prices often jump on earnings.');
  const list = $('#fundamentals-list');
  if (!fundamentals) {
    list.innerHTML = `<p class="quiet">${pending ? 'Company facts are loading.' : 'Company facts are unavailable from the data source.'}</p>`;
    return;
  }
  const { valuation: v, financialPosition: f, profitability: p, events: e } = fundamentals;
  const items = [
    ['Market value', v.marketCap, (x) => `$${quantity(x)}`], ['Price to earnings', v.pe, (x) => decimal(x, 1)], ['Forward price to earnings', v.forwardPe, (x) => decimal(x, 1)],
    ['EV to EBITDA', v.evToEbitda, (x) => decimal(x, 1)], ['Free cash flow', f.freeCashflow, (x) => `$${quantity(x)}`], ['Debt', f.debt, (x) => `$${quantity(x)}`],
    ['Operating margin', p.operatingMargin, percent], ['Return on equity', p.roe, percent],
    ['Dividend yield', e.dividendYield, (x) => percent(x, 2)], ['Ex-dividend date', e.exDividendDate, (x) => escapeHtml(x)],
  ];
  const present = items.filter(([, value]) => value !== null && value !== undefined && value !== '');
  const missing = items.filter((item) => !present.includes(item)).map(([name]) => name.toLowerCase().replace('ev to ebitda', 'EV to EBITDA'));
  list.innerHTML = `${present.length ? `<dl class="facts">${present.map(([name, value, format]) => fact(name, format(value))).join('')}</dl>` : ''}${missing.length ? `<p class="quiet">Not supplied by the data source: ${missing.join(', ')}.</p>` : ''}`;
}

export function renderAnalysis(a, fundamentals, pending) {
  document.querySelectorAll('.ticker-name').forEach((element) => { element.textContent = a.option.ticker; });
  renderVerdict(a);
  renderQuote(a);
  renderVolatility(a);
  renderGreeks(a);
  renderMethod(a);
  renderCompany(a, fundamentals, pending);
  renderScenarios(a);
  renderPayoff(a);
}
