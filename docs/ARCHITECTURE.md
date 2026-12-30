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
| Domain | `src/domain/` | Provider-neutral option validation, expiration time (4:00 pm New York), and shared primitives |
| Valuation | `src/valuation/` | Stand-alone Black–Scholes and CRR binomial models, and the choice of model by exercise style |
| Analytics | `src/analytics/` | Historical volatility, liquidity, probability/payoff, scenarios |
| Decision | `src/decision/` | Headline estimate and model range, configurable classification, explainable confidence |
| Application | `src/services/analysis-service.js` | Orchestrates calculations without UI coupling |
| Presentation | `public/` | Fetches API results and renders them. `app.js` holds state, loading, and events; `render.js` draws the analysis; `format.js` formats values; `pricing.js` holds the browser pricing copies; `fonts/` holds the self-hosted typeface and its license. The approximate table delta and the what-if sliders use small browser copies of the pricing models; all other values come from the server |

## Data quality

Every option-chain response includes its provider, the provider's own quote timestamp (`sourceTimestamp`), and the fetch time (`fetchedAt`). The dashboard shows the provider timestamp. When it has no time zone, it is displayed exactly as supplied. The default provider uses Cboe for delayed options, Yahoo only for price history, and Nasdaq only for basic summary data. The analysis response identifies missing historical/fundamental sources. Missing numbers remain `null`; the API does not silently use synthetic quotes. The cache status tells the UI whether a response was freshly loaded or served from its one-minute cache.

Each expiration and option carries `expiresAt`, the exact expiry instant. Use it for time calculations; `epoch` only identifies the expiration date. `selectedEpoch` names the expiration whose contracts were returned.

## Volatility and fair value

The analysis response keeps two volatilities apart:

- `valuationVolatility` prices `models` and `consensus`. It is a user assumption if given, otherwise realized volatility at the longest available lookback. It is null when there is no price history, and then fair value is null too.
- `assumptions.volatility` is the option's implied volatility (or a user assumption). It drives Greeks, probability, and scenarios.

`consensus.estimatedValue` is the binomial tree value for American contracts and the Black–Scholes value for European contracts, never an average. `low` and `high` span all models. `marketPrice` and the values derived from it are null when no usable price exists.

## Server address

`src/server.js` listens on `127.0.0.1:3000`. The `HOST` and `PORT` environment variables override this. The server has no authentication, so expose it beyond the local machine only on a trusted network.

## Adding a data provider

1. Extend `MarketDataProvider` in `src/data/providers/provider.js`.
2. Return the same provider-neutral shapes as `CboeDelayedProvider`: chain/underlying/expiries/options (including `expiresAt`, `selectedEpoch`, and `exerciseStyle`), price array, and normalized fundamentals.
3. Construct it in `src/server.js` (or introduce a provider registry when multiple sources need routing).
4. Add a contract test proving missing and stale fields are represented rather than filled.

## Adding a valuation model

1. Implement an object with `id`, `displayName`, and `price(input)` in `src/valuation/`.
2. Add it to `models` in `createAnalysis`.
3. The dashboard lists it automatically and it widens the `low` to `high` range. The headline estimate still comes from the model chosen in `src/valuation/exercise-style.js`.
4. Add known-value and edge-case tests in `test/`.

## Confidence score

The score is an explainable weighted total configured in `config.confidence`. It evaluates realized-volatility stability across lookbacks, liquidity, data completeness, volatility-history availability, DTE, and earnings risk. An unknown earnings date earns no event-risk points. The returned result always includes positive factors and cautions. It is a data-quality/estimate-reliability signal, not a probability of profit.

## Test and validation notes

`npm test` uses Node's built-in test runner. Tests cover canonical Black–Scholes call and put values, put-call parity, binomial convergence, zero-time/zero-volatility behavior, deterministic volatility, classification thresholds, confidence bounds, scenario repricing, expiration time, market-price selection, provider normalization, and server routes. `test/browser-pricing.test.js` checks that the browser pricing copies match the server models. Provider tests use stubbed responses; they do not contact the live sources.
