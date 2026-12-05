import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { Transaction } from '@mysten/sui/transactions';
import { verifyTransactionSignature } from '@mysten/sui/verify';
import { address } from './quote-protocol.mjs';
import { checkNetwork, client, identity, load, market, quoteKey, readVault, save, signer } from './common.mjs';

const [action, first, second] = process.argv.slice(2);
const suiCoin = '0x2::sui::SUI';
const digestPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const requestedBudget = 30_000_000;
const include = { effects: true, objectTypes: true };

async function lookup(digest) {
  try {
    return await client.getTransaction({ digest, include, signal: AbortSignal.timeout(7000) });
  } catch (error) {
    if (error.code === 'NOT_FOUND' || error.reason === 'notFound') return null;
    throw error;
  }
}

async function prepare(owner, units) {
  assert(address.test(owner) && /^[1-9][0-9]{0,8}$/.test(units), 'Expected a full Sui wallet address and integer MERAKQA amount');
  assert(!load('vault.json'), 'This starter already has a linked vault');
  const existing = load('vault-intent.json');
  if (existing) {
    assert(existing.owner === owner && existing.units === units,
      'A different wallet or amount already has a saved intent');
    return existing;
  }
  const [price, { balance }] = await Promise.all([
    client.getReferenceGasPrice(),
    client.getBalance({ owner, coinType: suiCoin, signal: AbortSignal.timeout(7000) }),
  ]);
  assert(BigInt(balance.balance) >= BigInt(requestedBudget), 'The maker wallet needs Sui Testnet gas');
  const tx = new Transaction();
  tx.setSender(owner);
  tx.setGasBudget(requestedBudget);
  tx.setGasPrice(price.referenceGasPrice);
  if (BigInt(balance.coinBalance) < BigInt(requestedBudget)) {
    assert(BigInt(balance.addressBalance) >= BigInt(requestedBudget), 'The maker needs a gas coin or sufficient address balance');
    const { systemState } = await client.getCurrentSystemState();
    const epoch = BigInt(systemState.epoch);
    tx.setGasPayment([]);
    tx.setExpiration({ ValidDuring: {
      minEpoch: String(epoch), maxEpoch: String(epoch + 1n),
      minTimestamp: null, maxTimestamp: null, chain: market.chainId, nonce: randomBytes(4).readUInt32LE(),
    } });
  }
  const publicKey = quoteKey(signer());
  const initial = tx.coin({ type: market.tokenType, balance: BigInt(units), useGasCoin: false });
  tx.moveCall({
    target: market.packageId + '::maker_vault::open', typeArguments: [market.tokenType],
    arguments: [tx.pure.address(market.router), tx.pure.vector('u8', [...Buffer.from(publicKey, 'hex')]), initial],
  });
  const bytes = await tx.build({ client });
  const simulation = await client.simulateTransaction({ transaction: bytes, doGasSelection: false });
  assert.equal(simulation.$kind, 'Transaction', simulation.FailedTransaction?.status?.error?.message);
  const intent = { network: 'sui:testnet', owner, units, quoteKey: publicKey,
    transaction: Buffer.from(bytes).toString('base64'), digest: await tx.getDigest() };
  save('vault-intent.json', intent);
  return intent;
}

async function bind(digest) {
  assert(digestPattern.test(digest), 'A Sui Testnet transaction digest is required');
  const old = load('vault.json');
  if (old) {
    assert.equal(old.openingDigest, digest, 'Starter is already bound to a different vault');
    return identity();
  }
  const signal = AbortSignal.timeout(30000);
  let result = await client.waitForTransaction({ digest, include, signal });
  while (result.$kind === 'Transaction' && result.Transaction.checkpoint == null) {
    await delay(750, null, { signal });
    result = await client.getTransaction({ digest, include, signal });
  }
  assert.equal(result.$kind, 'Transaction', 'The vault opening did not succeed on Sui Testnet');
  const tx = result.Transaction;
  const owner = tx.transaction?.sender?.address ?? tx.transaction?.sender ?? tx.effects.gasObject?.owner?.AddressOwner;
  const objects = tx.effects.changedObjects.filter((change) => change.outputOwner?.Shared &&
    tx.objectTypes[change.objectId] === market.packageId + '::maker_vault::Vault<' + market.tokenType + '>');
  assert.equal(objects.length, 1, 'Expected one shared Merak vault in the opening transaction');
  const intent = load('vault-intent.json');
  if (intent) assert.equal(intent.digest, digest, 'Transaction differs from the prepared wallet request');
  const actualOwner = intent?.owner ?? owner;
  assert(address.test(actualOwner), 'Prepare the wallet request before linking a vault');
  await readVault(objects[0].objectId, quoteKey(signer()), actualOwner);
  save('vault.json', { vault: objects[0].objectId, maker: actualOwner, openingDigest: digest });
  return identity();
}

async function submit() {
  const intent = load('vault-intent.json');
  assert(intent, 'Prepare a vault request first');
  const { signature } = JSON.parse(readFileSync(0, 'utf8'));
  const bytes = Buffer.from(intent.transaction, 'base64');
  const verified = await verifyTransactionSignature(bytes, signature);
  assert.equal(verified.toSuiAddress(), intent.owner, 'Signature is from a different wallet');
  const prior = await lookup(intent.digest);
  if (!prior) {
    const result = await client.executeTransaction({ transaction: bytes, signatures: [signature], include,
      signal: AbortSignal.timeout(25000) });
    assert.equal(result.$kind, 'Transaction', result.FailedTransaction?.status?.error?.message);
  }
  return bind(intent.digest);
}

await checkNetwork();
let result;
switch (action) {
  case 'identity': result = identity(); break;
  case 'prepare-vault': result = await prepare(first, second); break;
  case 'submit-vault': result = await submit(); break;
  case 'bind-vault': result = await bind(first); break;
  default: throw Error('Use identity, prepare-vault WALLET MERAKQA, submit-vault, or bind-vault DIGEST');
}
console.log(JSON.stringify(result));
