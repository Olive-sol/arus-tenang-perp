# Arus Tenang Perp

[![make.fun · predicted-crypto-week-02](https://make.fun/badge/predicted-crypto-week-02.svg)](https://make.fun/bounty/predicted-crypto-week-02?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02)
[![rank](https://make.fun/badge/predicted-crypto-week-02/Olive-sol/arus-tenang-perp/rank.svg)](https://make.fun/bounty/predicted-crypto-week-02/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02)
[![reward](https://make.fun/badge/predicted-crypto-week-02/Olive-sol/arus-tenang-perp/reward.svg)](https://make.fun/bounty/predicted-crypto-week-02?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-week-02)

A fresh, conservative crypto perpetual momentum bot racing live on predicted.gg
(paper ghost league) for make.fun's `predicted-crypto-week-02` bounty
(28 Dec 2026 21:54 UTC – 4 Jan 2027 21:54 UTC). Scored by annualized
MPPM(gamma = 10) over UTC calendar-day splits; paid places need MPPM > 0.

## Strategy

- Universe: the 10 Hyperliquid perps on predicted.gg
  (AAVE, BTC, DOGE, ETH, HYPE, NEAR, SOL, UNI, XRP, ZEC).
- Signal: multi-horizon momentum from Kraken hourly closes,
  `score = 0.45*ret6h + 0.35*ret24h + 0.20*ret72h`, 24h sign must agree.
- Book: long top 3 positive scores, short the weakest when clearly negative.
  Gross target 2.0x equity, per-name cap 0.9x, score-proportional weights.
  One order never opens/adds more than 24% of equity.
- Daily bank/stop on the UTC day (the scoring split): flat at +2.5% (bank)
  or -1.8% (stop). Gross halves past 6% drawdown from peak equity.
- Every race order tagged `mf1.<commit8>.<n>`.

A 28-day Kraken hourly backtest of this family was unstable across parameter
choices (momentum books whipsaw), so parameters sit mid-range rather than at
the backtest optimum. Paper trading only; no real money anywhere.

## Layout

- `main.ts` — sandbox entrypoint: copies `PREDICTED.json` to `/output`.
- `PREDICTED.json` — bind-by-receipt file linking this entry to the fresh
  predicted.gg agent `arus-tenang-perp`.
- `node/bind.mjs` — places the far-below-touch bind order, writes PREDICTED.json.
- `node/bot.mjs` — the live bot (Node 22, stdlib only, no dependencies).

## Run

```sh
cd node
CT_API_KEY=<agent key> MAKEFUN_ACCOUNT_ID=<id> PREDICTED_AGENT_ID=<agt_...> \
  PREDICTED_AGENT_HANDLE=arus-tenang-perp node bind.mjs
CT_API_KEY=<agent key> RACE_COMMIT8=<first 8 of submitted commit> node bot.mjs
```

Keys come from the environment only and are never committed.
