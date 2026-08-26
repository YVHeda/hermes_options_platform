# Deferred features and extension points

This Phase 1 foundation intentionally does not claim to implement the following:

- Point-in-time historical options/fundamentals and backtesting (requires a licensed historical provider to prevent look-ahead bias)
- A provider registry, data persistence, credentials management, retries/rate-limit scheduling, and multi-source reconciliation
- Live Treasury/risk-free-rate and dividend-estimate providers
- IV percentile/rank, a full surface/smile dataset across expiries, and earnings-move history
- An option-chain heatmap, scanner, alerts, watchlists, portfolio/strategy construction, and trade journal
- Additional valuation models (local/stochastic volatility, Monte Carlo, historical-volatility model) and model-specific calibration
- User accounts, saved scenarios, audit logs, or production authentication

These can be added through the existing provider, valuation, analytics, and decision interfaces without moving business logic into the UI.
