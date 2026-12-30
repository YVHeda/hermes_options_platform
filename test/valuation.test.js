import test from 'node:test';
import assert from 'node:assert/strict';
import { BlackScholesModel } from '../src/valuation/black-scholes.js';
import { BinomialTreeModel } from '../src/valuation/binomial-tree.js';

const call = { spot: 100, strike: 100, time: 1, rate: 0.05, volatility: 0.2, dividendYield: 0, type: 'call' };

test('Black–Scholes call matches a known reference value', () => {
  assert.ok(Math.abs(BlackScholesModel.price(call) - 10.4506) < 0.002);
});

test('Black–Scholes put matches a known reference value', () => {
  assert.ok(Math.abs(BlackScholesModel.price({ ...call, type: 'put' }) - 5.5735) < 0.002);
});

test('put-call parity holds for European values', () => {
  const c = BlackScholesModel.price(call);
  const p = BlackScholesModel.price({ ...call, type: 'put' });
  assert.ok(Math.abs((c - p) - (100 - 100 * Math.exp(-0.05))) < 0.003);
});

test('binomial value converges near Black–Scholes for a non-dividend call', () => {
  const bsm = BlackScholesModel.price(call);
  const tree = BinomialTreeModel.price({ ...call, american: false }, 400);
  assert.ok(Math.abs(tree - bsm) < 0.03);
});

test('near-expiration and zero-volatility values return intrinsic value', () => {
  assert.equal(BlackScholesModel.price({ ...call, spot: 120, time: 0, volatility: 0 }), 20);
  assert.equal(BlackScholesModel.price({ ...call, spot: 80, type: 'put', time: 0, volatility: 0 }), 20);
});

test('binomial tree handles very low volatility without failing', () => {
  for (const volatility of [0.002, 0.0001]) {
    for (const time of [1, 3]) {
      const input = { ...call, volatility, time };
      const expected = 100 - 100 * Math.exp(-0.05 * time);
      assert.ok(Math.abs(BinomialTreeModel.price(input) - expected) < 0.01);
      assert.equal(BinomialTreeModel.price({ ...input, strike: 120, type: 'put' }), 20);
    }
  }
});
