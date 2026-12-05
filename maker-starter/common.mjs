import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { address } from './quote-protocol.mjs';

export const market = Object.freeze(JSON.parse(readFileSync(new URL('./market.json', import.meta.url), 'utf8')));
export const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://fullnode.testnet.sui.io:443' });
const data = process.env.MERAK_DATA ?? fileURLToPath(new URL('./.maker-data/', import.meta.url));
const file = (name) => join(data, name);
const makerVaultType = market.packageId + '::maker_vault::Vault<' + market.tokenType + '>';
mkdirSync(data, { mode: 0o700, recursive: true });

function optional(filePath) {
  try { return readFileSync(filePath, 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function checkNetwork() {
  const response = await client.getChainIdentifier({ signal: AbortSignal.timeout(8000) });
  assert.equal(response.chainIdentifier, market.chainId, 'Expected the configured Sui Testnet chain');
}

export function signer() {
  const path = file('quote.key');
  const present = optional(path);
  if (present) return Ed25519Keypair.fromSecretKey(present.trim());
  const pending = file('.quote-' + randomUUID());
  writeFileSync(pending, Ed25519Keypair.generate().getSecretKey() + '\n', { mode: 0o600, flag: 'wx' });
  try {
    linkSync(pending, path);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  } finally {
    unlinkSync(pending);
  }
  return Ed25519Keypair.fromSecretKey(readFileSync(path, 'utf8').trim());
}

export const quoteKey = (key) => Buffer.from(key.getPublicKey().toRawBytes()).toString('hex');

export function load(name) {
  const raw = optional(file(name));
  return raw == null ? null : JSON.parse(raw);
}

export function save(name, value) {
  const pending = file('.state-' + randomUUID());
  writeFileSync(pending, JSON.stringify(value) + '\n', { mode: 0o600, flag: 'wx' });
  renameSync(pending, file(name));
}

export function identity(key = signer()) {
  const binding = load('vault.json');
  return { network: 'sui:testnet', packageId: market.packageId, tokenType: market.tokenType,
    quoteKey: quoteKey(key), ...(binding ?? {}) };
}

export async function readVault(vault, publicKey, owner) {
  assert(address.test(vault), 'A full Sui vault ID is required');
  const { object } = await client.getObject({ objectId: vault, include: { json: true },
    signal: AbortSignal.timeout(2800) });
  assert.equal(object.type, makerVaultType, 'Unexpected vault package or settlement coin type');
  assert(object.owner?.Shared, 'The configured maker vault must be shared');
  const body = object.json;
  assert.equal(body.maker, owner, 'Vault belongs to a different wallet');
  assert.equal(body.router, market.router, 'Vault uses a different testnet router');
  const raw = body.quote_key;
  assert(Array.isArray(raw) || typeof raw === 'string', 'Vault signing key is missing');
  const bytes = Buffer.from(raw, Array.isArray(raw) ? undefined : 'base64');
  assert.equal(bytes.toString('hex'), publicKey, 'Vault uses a different signing key');
  const balance = body.inventory?.value ?? body.inventory;
  assert(typeof balance === 'string' || typeof balance === 'number', 'Vault inventory is missing');
  return BigInt(balance);
}
