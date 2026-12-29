# AGENT.md — Arus Tenang Perp (predicted-crypto-week-02)

- Fresh project built 29 Dec 2026 for this bounty only. Paper ghost league;
  never real money, never commit API keys (env only: CT_API_KEY, RACE_COMMIT8).
- Sandbox `main.ts` only copies PREDICTED.json to /output. Live bot is
  `node/bot.mjs` on our own machine against https://api.predicted.gg.
- Hard gates: agent created after opening, pre_window_fills == 0, crypto fills
  only, >= 10 window fills, >= 80% orders tagged mf1.<commit8>.<n>, custom
  display name + avatar kept through the deadline (4 Jan 2027 21:54 UTC).
- Do not change bot code after orders start unless you accept that earlier
  tags name the old commit; tune via env (GROSS, POLL_SEC) instead.
- Monitor: GET /v1/account, /v1/positions, /v1/fills with the agent key;
  public window at GET /v1/agents/arus-tenang-perp/window.
