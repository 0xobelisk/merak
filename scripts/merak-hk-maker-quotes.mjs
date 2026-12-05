import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Ed25519PublicKey } from '@mysten/sui/keypairs/ed25519';

export const hex32 = /^[a-f0-9]{32}$/;
export const address = /^0x[a-f0-9]{64}$/;
const signaturePattern = /^[a-f0-9]{128}$/;
const domain = Buffer.from('merak-rfq-sui-testnet-v1');
const coin = /^0x[a-f0-9]{64}::test_settlement::TEST_SETTLEMENT$/;
const max = 10_000;
const asU64 = (value) => {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
};

export function checkMarket(market) {
  assert([market.packageId, market.router].every((value) => address.test(value)));
  assert(coin.test(market.tokenType));
  assert.equal(market.makers.length, 2);
  for (const maker of market.makers) {
    assert(['A', 'B'].includes(maker.label));
    assert(address.test(maker.maker) && address.test(maker.vault));
    assert(/^[a-f0-9]{64}$/.test(maker.quoteKey));
    const url = new URL(maker.url);
    assert(url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === '127.0.0.1'));
    assert(url.pathname === '/quote' && !url.search && !url.hash && !url.username && !url.password);
  }
  for (const name of ['label', 'maker', 'vault', 'quoteKey', 'url']) {
    assert.equal(new Set(market.makers.map((maker) => maker[name])).size, 2);
  }
  return market;
}

export function checkTerms(order) {
  assert(hex32.test(order.orderId) && address.test(order.buyer));
  assert([order.paidMist, order.minimumUnits].every((value) => Number.isInteger(value) && value > 0 && value <= max));
  assert(Number.isSafeInteger(order.expiresAt) && order.expiresAt > 0);
}

export function offerMessage(order, offer) {
  checkTerms(order);
  assert(address.test(offer.vault));
  assert(Number.isSafeInteger(offer.receivedUnits) && offer.receivedUnits >= order.minimumUnits);
  // BCS layout of maker_vault::Terms. The 16-byte nonce is a vector<u8>.
  return Buffer.concat([domain, Buffer.from(offer.vault.slice(2), 'hex'), Buffer.from([16]),
    Buffer.from(order.orderId, 'hex'), Buffer.from(order.buyer.slice(2), 'hex'),
    ...[order.paidMist, order.minimumUnits, offer.receivedUnits, order.expiresAt].map(asU64)]);
}

export const commitmentFor = (order, offer) => createHash('sha256').update(offerMessage(order, offer)).digest('hex');

export async function collectMakerQuote(market, order) {
  checkTerms(order);
  const { orderId, buyer, paidMist, minimumUnits, expiresAt } = order;
  const terms = { orderId, buyer, paidMist, minimumUnits, expiresAt };
  const results = await Promise.allSettled(market.makers.map(async (maker) => {
    const reply = await fetch(maker.url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(terms),
      signal: AbortSignal.timeout(3500), redirect: 'error',
    });
    if (reply.status === 409) return null;
    assert(reply.ok, 'Maker did not return a quote');
    const offered = await reply.json();
    assert.equal(offered.vault, maker.vault);
    assert(signaturePattern.test(offered.signature));
    const offer = { vault: offered.vault, receivedUnits: offered.receivedUnits, signature: offered.signature };
    const key = new Ed25519PublicKey(Buffer.from(maker.quoteKey, 'hex'));
    assert(await key.verify(offerMessage(terms, offer), Buffer.from(offer.signature, 'hex')));
    return offer;
  }));
  const offers = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
  offers.sort((a, b) => b.receivedUnits - a.receivedUnits || (a.vault < b.vault ? -1 : 1));
  if (!offers.length) {
    if (results.some((result) => result.status === 'fulfilled')) return null;
    throw Error('Both maker quote services are unavailable');
  }
  return { ...terms, offers, commitment: commitmentFor(terms, offers[0]) };
}
