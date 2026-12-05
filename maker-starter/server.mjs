import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { checkTerms, offerMessage } from './quote-protocol.mjs';
import { checkNetwork, identity, load, readVault, signer } from './common.mjs';

const rate = Number(process.env.MERAK_UNITS_PER_MIST ?? 12);
assert(Number.isInteger(rate) && rate > 0 && rate <= 10_000, 'Invalid test quote rate');
const maximumQuoteLifetimeMs = 240_000;
const clockToleranceMs = 5000;
const key = signer();
await checkNetwork();
let inFlight = 0;

function respond(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    return respond(res, 200, { status: load('vault.json') ? 'ready' : 'awaiting_vault', network: 'sui:testnet' });
  }
  if (req.method === 'GET' && req.url === '/identity') return respond(res, 200, identity(key));
  if (req.method !== 'POST' || req.url !== '/quote') return respond(res, 404, { error: 'not_found' });
  if (!load('vault.json')) return respond(res, 503, { error: 'vault_required' });
  if (inFlight >= 8) return respond(res, 503, { error: 'busy' });
  inFlight++;
  try {
    const pieces = [];
    let size = 0;
    for await (const data of req) {
      size += data.length;
      if (size > 2048) return respond(res, 413, { error: 'request_too_large' });
      pieces.push(data);
    }
    let terms;
    try {
      terms = JSON.parse(Buffer.concat(pieces).toString('utf8'));
      checkTerms(terms);
      const lifetime = terms.expiresAt - Date.now();
      assert(lifetime > 0 && lifetime <= maximumQuoteLifetimeMs + clockToleranceMs);
    } catch {
      return respond(res, 400, { error: 'invalid_terms' });
    }
    const { vault, maker, quoteKey } = identity(key);
    const receivedUnits = terms.paidMist * rate;
    if (receivedUnits < terms.minimumUnits || BigInt(receivedUnits) > await readVault(vault, quoteKey, maker)) {
      return respond(res, 409, { error: 'not_offered' });
    }
    const offer = { vault, receivedUnits };
    const signature = Buffer.from(await key.sign(offerMessage(terms, offer))).toString('hex');
    return respond(res, 200, { ...offer, signature });
  } catch (error) {
    console.error('Maker quote unavailable:', error.message);
    if (!res.headersSent) respond(res, 503, { error: 'quote_unavailable' });
  } finally {
    inFlight--;
  }
});
server.requestTimeout = 5000;
server.headersTimeout = 5000;
const port = Number(process.env.MERAK_MAKER_PORT ?? 8787);
assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Invalid maker port');
server.listen(port, process.env.MERAK_BIND ?? '0.0.0.0');
