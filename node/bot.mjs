// Arus Tenang Perp — live bot for predicted-crypto-week-02 (Node 22, stdlib only).
//
// Strategy (built for MPPM gamma=10, which punishes daily variance hard):
//   * Universe: the 10 Hyperliquid perps listed on predicted.gg.
//   * Signal: multi-horizon momentum from Kraken hourly closes
//     score = 0.45*ret6h + 0.35*ret24h + 0.20*ret72h, 24h sign must agree.
//   * Book: long the top 3 positive scores, short the single weakest when it is
//     clearly negative. Gross target 2.0x equity, per-name cap 0.9x, weights
//     proportional to |score|. No leverage beyond the book itself; a single
//     order never opens/adds more than 24% of equity (venue cap is 25%).
//   * Daily bank/stop (UTC day, matching the scoring splits): at +2.5% on the
//     day go flat and bank it; at -1.8% go flat and stop the bleeding.
//   * Drawdown brake: gross halves past 6% drawdown from the equity peak.
//   * Every race order is tagged mf1.<commit8>.<n> with a persisted counter.
//
// Env (never commit): CT_API_KEY, RACE_COMMIT8. Optional: GROSS, POLL_SEC,
// STATE_FILE, ONCE=1 for a single cycle.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const API = 'https://api.predicted.gg';
const COINS = ['BTC', 'ETH', 'SOL', 'DOGE', 'XRP', 'ZEC', 'AAVE', 'NEAR', 'UNI', 'HYPE'];
const KRAKEN_PAIR = { BTC: 'XXBTZUSD' };
const GROSS = Number(process.env.GROSS || 2.0);
const PER_NAME_CAP = 0.9;
const ORDER_CAP_FRAC = 0.24;
const DIFF_MIN_FRAC = 0.06;
const DAY_BANK = 0.025;
const DAY_STOP = -0.018;
const POLL_SEC = Math.max(60, Number(process.env.POLL_SEC || 1200));
const STATE_FILE = resolve(process.env.STATE_FILE || '../state.json');

function need(name) {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}
const apiKey = need('CT_API_KEY');
const commit8 = need('RACE_COMMIT8').toLowerCase();
if (!/^[0-9a-f]{8}$/.test(commit8)) throw new Error('RACE_COMMIT8 must be 8 hex chars');

function loadState() {
  try { return JSON.parse(readFileSync(STATE_FILE, 'utf8')); }
  catch { return { seq: Math.floor(Date.now() / 1000), day: '', dayStartEquity: 0, peakEquity: 0 }; }
}
function saveState(s) { writeFileSync(STATE_FILE, JSON.stringify(s, null, 2) + '\n'); }
const state = loadState();
const log = (...a) => console.log(`[${new Date().toISOString()}]`, ...a);

async function api(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    signal: AbortSignal.timeout(30_000),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}`, ...(init.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}: ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

async function hourlyCloses(coin) {
  const pair = KRAKEN_PAIR[coin] || `${coin}USD`;
  const res = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=60`,
    { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } });
  const doc = await res.json();
  const key = Object.keys(doc.result || {}).find((k) => k !== 'last');
  if (!key) throw new Error(`kraken ${coin}: ${(doc.error || []).join(',')}`);
  return doc.result[key].map((c) => Number(c[4])); // closes, oldest first
}
const ret = (closes, h) => closes.length > h ? closes.at(-1) / closes.at(-1 - h) - 1 : null;

async function allPrices() {
  const prices = new Map();
  for (const coin of COINS) {
    try { prices.set(`${coin}-PERP.HYPERLIQUID`, (await hourlyCloses(coin)).at(-1)); }
    catch (e) { log(`price ${coin} failed: ${e.message}`); }
  }
  return prices;
}

async function targets(equity) {
  const day = new Date().toISOString().slice(0, 10);
  if (state.day !== day || !state.dayStartEquity) {
    state.day = day; state.dayStartEquity = equity;
  }
  state.peakEquity = Math.max(state.peakEquity || 0, equity);
  const dayRet = equity / state.dayStartEquity - 1;
  const drawdown = 1 - equity / state.peakEquity;
  log(`equity ${equity.toFixed(2)} dayRet ${(dayRet * 100).toFixed(2)}% dd ${(drawdown * 100).toFixed(2)}%`);
  if (dayRet >= DAY_BANK) { log('day bank hit, going flat'); return { want: new Map(), prices: await allPrices() }; }
  if (dayRet <= DAY_STOP) { log('day stop hit, going flat'); return { want: new Map(), prices: await allPrices() }; }

  const scored = [];
  const prices = new Map();
  for (const coin of COINS) {
    try {
      const closes = await hourlyCloses(coin);
      prices.set(`${coin}-PERP.HYPERLIQUID`, closes.at(-1));
      const r6 = ret(closes, 6), r24 = ret(closes, 24), r72 = ret(closes, 72);
      if (r6 === null || r24 === null || r72 === null) continue;
      scored.push({ coin, price: closes.at(-1), r24, score: 0.45 * r6 + 0.35 * r24 + 0.20 * r72 });
    } catch (e) { log(`price ${coin} failed: ${e.message}`); }
  }
  scored.sort((a, b) => b.score - a.score);
  log('scores', scored.map((s) => `${s.coin}:${(s.score * 100).toFixed(1)}`).join(' '));

  const gross = drawdown > 0.06 ? GROSS / 2 : GROSS;
  const longs = scored.slice(0, 3).filter((s) => s.score > 0.004 && s.r24 > 0);
  const weakest = scored.at(-1);
  const shorts = weakest && weakest.score < -0.012 && weakest.r24 < 0 ? [weakest] : [];
  const picks = [...longs.map((s) => ({ ...s, dir: 1 })), ...shorts.map((s) => ({ ...s, dir: -1 }))];
  const total = picks.reduce((a, s) => a + Math.abs(s.score), 0);
  const out = new Map();
  if (total > 0) {
    for (const p of picks) {
      const frac = Math.min(PER_NAME_CAP, gross * Math.abs(p.score) / total);
      out.set(`${p.coin}-PERP.HYPERLIQUID`, { frac: p.dir * frac, price: p.price });
    }
  }
  return { want: out, prices };
}

let increments = null;
async function qtyIncrement(symbol) {
  if (!increments) {
    increments = new Map();
    const doc = await api('/v1/instruments?asset_class=crypto&limit=500');
    for (const i of doc.items || []) increments.set(i.symbol, Number(i.qty_increment || 0));
  }
  return increments.get(symbol) || 0;
}

async function cycle() {
  const [account, posList] = await Promise.all([api('/v1/account'), api('/v1/positions')]);
  const equity = Number(account.equity);
  if (!(equity > 0)) throw new Error('equity unavailable');
  const positions = new Map((posList.items || []).map((p) => [String(p.symbol), Number(p.qty || 0)]));
  const { want, prices } = await targets(equity);
  const symbols = new Set([...positions.keys(), ...want.keys()]);

  for (const symbol of symbols) {
    if (!symbol.includes('-PERP.')) continue; // never touch anything outside our book
    const t = want.get(symbol);
    const price = t?.price || prices.get(symbol);
    if (!price) { log(`${symbol} held but no price, skipping`); continue; }
    const heldQty = positions.get(symbol) || 0;
    const targetQty = ((t?.frac || 0) * equity) / price;
    let deltaQty = targetQty - heldQty;
    if (Math.abs(deltaQty * price) < equity * DIFF_MIN_FRAC) continue;
    // One tranche per cycle, capped below the venue's 25%-of-equity order rule.
    const capQty = (equity * ORDER_CAP_FRAC) / price;
    deltaQty = Math.max(-capQty, Math.min(capQty, deltaQty));
    const inc = await qtyIncrement(symbol);
    let qtyNum = Math.abs(deltaQty);
    if (inc > 0) qtyNum = Math.floor(qtyNum / inc + 1e-9) * inc;
    const qty = qtyNum.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
    if (!(Number(qty) > 0)) continue;
    state.seq += 1; saveState(state);
    const clientOrderId = `mf1.${commit8}.${state.seq}`;
    try {
      const accepted = await api('/v1/orders', {
        method: 'POST',
        body: JSON.stringify({
          client_order_id: clientOrderId, symbol, asset_class: 'crypto',
          side: deltaQty > 0 ? 'buy' : 'sell', type: 'market', qty, time_in_force: 'gtc',
        }),
      });
      log(`${deltaQty > 0 ? 'buy' : 'sell'} ${qty} ${symbol} id=${clientOrderId} status=${accepted.order?.status || 'accepted'} order=${accepted.receipt?.order_id || ''}`);
    } catch (e) {
      log(`${symbol} order refused: ${e.message}`);
    }
  }
  saveState(state);
}

log(`Arus Tenang Perp bot start commit8=${commit8} gross=${GROSS} poll=${POLL_SEC}s`);
while (true) {
  try { await cycle(); } catch (e) { log(`cycle error: ${e.message}`); }
  if (process.env.ONCE === '1') break;
  await new Promise((r) => setTimeout(r, POLL_SEC * 1000));
}
