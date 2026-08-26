# Architecture

The application deliberately separates data acquisition from the domain, calculations, decision logic, and presentation:

```
Provider -> normalization/cache -> domain inputs -> valuation + analytics -> decision layer -> HTTP API -> dashboard
```

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Configuration | `src/config.js` | All user-facing thresholds, weights, defaults, and lookbacks |
| Data | `src/data/` | Provider contract, Cboe delayed-chain implementation, normalizers, cache, provenance |
| Domain | `src/domain/` | Provider-neutral option validation and shared primitives |
| Valuation | `src/valuation/` | Stand-alone Black–Scholes and CRR binomial models |
| Analytics | `src/analytics/` | Historical volatility, liquidity, probability/payoff, scenarios |
| Decision | `src/decision/` | Consensus, configurable classification, explainable confidence |
| Application | `src/services/analysis-service.js` | Orchestrates calculations without UI coupling |
| Presentation | `public/` | Fetches API results and renders values only; contains no valuation math |

## Data quality

Every option-chain response includes its provider and fetch timestamp. The default provider uses Cboe for delayed options, Yahoo only for price history, and Nasdaq only for basic summary data. The analysis response identifies missing historical/fundamental sources. Missing numbers remain `null`; the API does not silently use synthetic quotes. The cache status tells the UI whether a response was freshly loaded or served from its one-minute cache.

## Adding a data provider

1. Extend `MarketDataProvider` in `src/data/providers/provider.js`.
2. Return the same provider-neutral shapes as `YahooFinanceProvider`: chain/underlying/expiries/options, price array, and normalized fundamentals.
3. Construct it in `src/server.js` (or introduce a provider registry when multiple sources need routing).
4. Add a contract test proving missing and stale fields are represented rather than filled.

## Adding a valuation model

1. Implement an object with `id`, `displayName`, and `price(input)` in `src/valuation/`.
2. Add it to `models` in `createAnalysis`.
3. The existing consensus and dashboard will display it automatically.
4. Add known-value and edge-case tests in `test/`.

## Confidence score

The score is an explainable weighted total configured in `config.confidence`. It evaluates model dispersion, liquidity, data completeness, volatility-history availability, DTE, and known pre-expiry earnings risk. The returned result always includes positive factors and cautions. It is a data-quality/estimate-reliability signal—not a probability of profit.

## Test and validation notes

`npm test` uses Node's built-in test runner. Tests cover canonical Black–Scholes call and put values, put-call parity, binomial convergence, zero-time/zero-volatility behavior, deterministic volatility, classification thresholds, confidence bounds, and scenario repricing.
