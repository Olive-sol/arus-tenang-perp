// Bind-by-receipt for predicted-crypto-week-02, written fresh for Arus Tenang Perp.
// Places one far-below-touch resting BTC-USD limit buy whose client_order_id is the
// deterministic mf1: nonce, then writes {handle, order, receipt} to ../PREDICTED.json.
// Env (never commit): CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
function base32Lower(bytes) {
  let out = '', buf = 0, bits = 0;
  for (const b of bytes) {
    buf = (buf << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out += ALPHABET[(buf >>> bits) & 31]; }
  }
  if (bits > 0) out += ALPHABET[(buf << (5 - bits)) & 31];
  return out;
}
export function bindNonce(slug, accountId, agentId) {
  const pre = `makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`;
  return 'mf1:' + base32Lower(createHash('sha256').update(pre, 'utf8').digest()).slice(0, 40);
}
function need(name) {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}
async function main() {
  const slug = process.env.COMPETITION_SLUG?.trim() || 'predicted-crypto-week-02';
  const nonce = bindNonce(slug, need('MAKEFUN_ACCOUNT_ID'), need('PREDICTED_AGENT_ID'));
  const res = await fetch('https://api.predicted.gg/v1/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${need('CT_API_KEY')}` },
    body: JSON.stringify({
      client_order_id: nonce, symbol: 'BTC-USD', asset_class: 'crypto',
      side: 'buy', type: 'limit', qty: '0.0001', limit_price: '1', time_in_force: 'gtc',
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.order || !body.receipt) {
    throw new Error(`bind failed HTTP ${res.status}: ${JSON.stringify(body).slice(0, 400)}`);
  }
  const out = resolve(process.env.PREDICTED_OUT?.trim() || '../PREDICTED.json');
  writeFileSync(out, JSON.stringify({ handle: need('PREDICTED_AGENT_HANDLE'), order: body.order, receipt: body.receipt }, null, 2) + '\n');
  console.log(`bound ${nonce} order ${body.receipt.order_id} -> ${out}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
