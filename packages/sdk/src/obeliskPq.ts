/**
 * Merak Protocol v2.0.0 client for Obelisk Post-Quantum Chain (`dubhe-pq-node` + `dubhe-sui-move-worker`).
 *
 * Zero external runtime dependencies: pure TypeScript BCS encoding/decoding, RFC 7693 BLAKE2b-256
 * ML-DSA-65 address derivation (`BLAKE2b-256(0x07 || pk_1952)`), and `\x0cDMV1` AllowlistedMove
 * transaction envelope signing (`protocolVersion = 1`, `DUBHE_CHAIN_TRANSACTION_MLDSA65_SIGNATURE_V1`).
 */

export const MERAK_OBELISK_PQ_CHAIN_ID = 'obelisk-commonware-pq-devnet';
export const MERAK_OBELISK_V2_ALLOWLIST_SHA256 =
  '085af4642d8088a0bba23cf477c7dc9980b2a666c28d0024029dc4ac30f0fc49';
export const MERAK_OBELISK_PQ_DMV1_PREFIX = new Uint8Array([0x0c, 0x44, 0x4d, 0x56, 0x31]);
export const MERAK_OBELISK_PQ_TX_NAMESPACE_MLDSA65_V1 =
  'DUBHE_CHAIN_TRANSACTION_MLDSA65_SIGNATURE_V1';
export const MERAK_OBELISK_PQ_MLDSA65_SCHEME_FLAG = 0x07;
export const MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN = 1952;
export const MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN = 3309;
export const MERAK_OBELISK_PQ_PROTOCOL_VERSION_MLDSA65 = 1n;

export const MERAK_ASSET_TYPE = {
  STANDARD: 0,
  LP: 1,
  SOULBOUND: 2
} as const;

export const NUMERON_REWARDS_DEFAULT_SPEC = {
  name: 'Numeron Rewards',
  symbol: 'NREW',
  description: 'Non-transferable Numeron Rewards points issued via Merak on Obelisk PQ Chain',
  decimals: 0,
  isMintable: true,
  isBurnable: true,
  isFreezable: true,
  isTransferable: false
} as const;

export interface ObeliskPqMlDsa65Signer {
  getPublicKey(): { toRawBytes(): Uint8Array };
  sign(bytes: Uint8Array): Uint8Array | Promise<Uint8Array>;
  toSuiAddress?: () => string;
}

export interface ObeliskPqReceipt {
  chain_id: string;
  digest: string;
  height: number;
  success: boolean;
  error?: string | null;
  event_count: number;
  post_state_root: string;
  signer_count: number;
  block_bcs_hex: string;
  move_execution?: Record<string, unknown> | null;
  finality_proof: {
    scheme: string;
    consensus_namespace: string;
    epoch: number;
    view: number;
    parent_view: number;
    block_digest: string;
    proposal_hex: string;
    signer_count: number;
    signer_indices: number[];
    signatures_hex: string[];
    certificate_hex: string;
  };
}

export interface ObeliskPqStatus {
  chain_id: string;
  height: number;
  consensus_scheme: string;
  consensus_namespace: string;
  post_state_root: string;
  committee_size: number;
  committee_mldsa65_public_keys: string[];
  committee_wots_c_epoch_roots: string[];
  move_worker_backend?: string;
  move_worker_allowlist_sha256?: string | null;
  protocol_versions: number[];
  pq_ready: boolean;
}

export interface MerakPqAssetSummary {
  assetId: string;
  index?: number;
  name: string;
  symbol: string;
  decimals: number;
  owner: string;
  isMintable: boolean;
  isBurnable: boolean;
  isFreezable: boolean;
  isTransferable: boolean;
  supply?: bigint;
  holders?: bigint;
}

export type ObeliskPqTxOptions = {
  signer?: ObeliskPqMlDsa65Signer;
  nonce?: bigint | number;
};

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

// ─── Pure TypeScript Hex / Byte / BCS Utilities ──────────────────────────────

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '');
  if (clean.length % 2 !== 0 || (clean.length > 0 && !/^[0-9a-fA-F]+$/.test(clean))) {
    throw new Error(`Invalid hex string: ${hex}`);
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function normalizeObeliskAddress(address: string): string {
  const clean = address.trim().toLowerCase().replace(/^0x/, '');
  if (!clean || clean.length > 64 || !/^[0-9a-f]+$/.test(clean)) {
    throw new Error(`Invalid Obelisk address: ${address}`);
  }
  return `0x${clean.padStart(64, '0')}`;
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

export function encodeUleb128(value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid ULEB128 value: ${value}`);
  }
  const out: number[] = [];
  let n = value;
  do {
    let byte = n & 0x7f;
    n >>>= 7;
    if (n !== 0) byte |= 0x80;
    out.push(byte);
  } while (n !== 0);
  return Uint8Array.from(out);
}

export function decodeUleb128(bytes: Uint8Array, offset = 0): { value: number; nextOffset: number } {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < bytes.length) {
    const byte = bytes[pos++];
    result |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value: result >>> 0, nextOffset: pos };
    shift += 7;
    if (shift > 35) throw new Error('ULEB128 overflow');
  }
  throw new Error('Unexpected EOF decoding ULEB128');
}

export function bcsBool(value: boolean): Uint8Array {
  return Uint8Array.of(value ? 1 : 0);
}

export function bcsU8(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new Error(`Invalid u8: ${value}`);
  }
  return Uint8Array.of(value);
}

export function bcsU64(value: bigint | number | string): Uint8Array {
  let n = typeof value === 'bigint' ? value : BigInt(value);
  if (n < 0n || n > 0xffffffffffffffffn) throw new Error(`Invalid u64: ${value}`);
  const out = new Uint8Array(8);
  for (let i = 0; i < 8; i += 1) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

export function bcsU256(value: bigint | number | string): Uint8Array {
  let n = typeof value === 'bigint' ? value : BigInt(value);
  if (n < 0n || n >= 1n << 256n) throw new Error(`Invalid u256: ${value}`);
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

export function bcsAddress(address: string): Uint8Array {
  return hexToBytes(normalizeObeliskAddress(address));
}

export function bcsBytes(input: Uint8Array | string): Uint8Array {
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : input;
  return concatBytes(encodeUleb128(bytes.length), bytes);
}

export function bcsVectorAddress(addresses: readonly string[]): Uint8Array {
  const parts: Uint8Array[] = [encodeUleb128(addresses.length)];
  for (const addr of addresses) parts.push(bcsAddress(addr));
  return concatBytes(...parts);
}

export function decodeBcsBool(hex: string): boolean {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 1 || (bytes[0] !== 0 && bytes[0] !== 1)) {
    throw new Error(`Invalid BCS bool: ${hex}`);
  }
  return bytes[0] === 1;
}

export function decodeBcsU8(hex: string): number {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 1) throw new Error(`Invalid BCS u8: ${hex}`);
  return bytes[0];
}

export function decodeBcsU64(hex: string): bigint {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 8) throw new Error(`Invalid BCS u64: ${hex}`);
  let out = 0n;
  for (let i = 7; i >= 0; i -= 1) out = (out << 8n) | BigInt(bytes[i]);
  return out;
}

export function decodeBcsU256(hex: string): bigint {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 32) throw new Error(`Invalid BCS u256: ${hex}`);
  let out = 0n;
  for (let i = 31; i >= 0; i -= 1) out = (out << 8n) | BigInt(bytes[i]);
  return out;
}

export function decodeBcsAddress(hex: string): string {
  const bytes = hexToBytes(hex);
  if (bytes.length !== 32) throw new Error(`Invalid BCS address: ${hex}`);
  return `0x${bytesToHex(bytes)}`;
}

export function decodeBcsUtf8Bytes(hex: string): string {
  const bytes = hexToBytes(hex);
  const { value: len, nextOffset } = decodeUleb128(bytes, 0);
  if (nextOffset + len !== bytes.length) throw new Error(`Invalid BCS vector<u8>: ${hex}`);
  return textDecoder.decode(bytes.subarray(nextOffset, nextOffset + len));
}

export function decodeBcsVectorU256(hex: string): bigint[] {
  const bytes = hexToBytes(hex);
  const { value: count, nextOffset } = decodeUleb128(bytes, 0);
  let pos = nextOffset;
  const out: bigint[] = [];
  for (let i = 0; i < count; i += 1) {
    if (pos + 32 > bytes.length) throw new Error('Truncated BCS vector<u256>');
    let n = 0n;
    for (let j = 31; j >= 0; j -= 1) n = (n << 8n) | BigInt(bytes[pos + j]);
    out.push(n);
    pos += 32;
  }
  return out;
}

// ─── RFC 7693 BLAKE2b-256 (BigInt64, Zero Dependencies) ──────────────────────

const BLAKE2B_IV = [
  0x6a09e667f3bcc908n,
  0xbb67ae8584caa73bn,
  0x3c6ef372fe94f82bn,
  0xa54ff53a5f1d36f1n,
  0x510e527fade682d1n,
  0x9b05688c2b3e6c1fn,
  0x1f83d9abfb41bd6bn,
  0x5be0cd19137e2179n
];

const BLAKE2B_SIGMA = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
  [14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3],
  [11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4],
  [7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8],
  [9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13],
  [2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9],
  [12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11],
  [13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10],
  [6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5],
  [10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0]
];

const MASK64 = 0xffffffffffffffffn;

function rotr64(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & MASK64;
}

export function blake2b256(input: Uint8Array): Uint8Array {
  const h = BLAKE2B_IV.slice();
  h[0] ^= 0x01010020n; // fanout=1, depth=1, digest_len=32

  const compress = (block: Uint8Array, t: bigint, isLast: boolean) => {
    const m = new Array<bigint>(16);
    for (let i = 0; i < 16; i += 1) {
      let w = 0n;
      for (let j = 7; j >= 0; j -= 1) w = (w << 8n) | BigInt(block[i * 8 + j]);
      m[i] = w;
    }
    const v = new Array<bigint>(16);
    for (let i = 0; i < 8; i += 1) {
      v[i] = h[i];
      v[i + 8] = BLAKE2B_IV[i];
    }
    v[12] ^= t & MASK64;
    v[13] ^= (t >> 64n) & MASK64;
    if (isLast) v[14] ^= MASK64;

    const G = (a: number, b: number, c: number, d: number, x: bigint, y: bigint) => {
      v[a] = (v[a] + v[b] + x) & MASK64;
      v[d] = rotr64(v[d] ^ v[a], 32n);
      v[c] = (v[c] + v[d]) & MASK64;
      v[b] = rotr64(v[b] ^ v[c], 24n);
      v[a] = (v[a] + v[b] + y) & MASK64;
      v[d] = rotr64(v[d] ^ v[a], 16n);
      v[c] = (v[c] + v[d]) & MASK64;
      v[b] = rotr64(v[b] ^ v[c], 63n);
    };

    for (let r = 0; r < 12; r += 1) {
      const s = BLAKE2B_SIGMA[r % 10];
      G(0, 4, 8, 12, m[s[0]], m[s[1]]);
      G(1, 5, 9, 13, m[s[2]], m[s[3]]);
      G(2, 6, 10, 14, m[s[4]], m[s[5]]);
      G(3, 7, 11, 15, m[s[6]], m[s[7]]);
      G(0, 5, 10, 15, m[s[8]], m[s[9]]);
      G(1, 6, 11, 12, m[s[10]], m[s[11]]);
      G(2, 7, 8, 13, m[s[12]], m[s[13]]);
      G(3, 4, 9, 14, m[s[14]], m[s[15]]);
    }
    for (let i = 0; i < 8; i += 1) h[i] ^= v[i] ^ v[i + 8];
  };

  let offset = 0;
  let counter = 0n;
  while (input.length - offset > 128) {
    counter += 128n;
    compress(input.subarray(offset, offset + 128), counter, false);
    offset += 128;
  }
  const tail = new Uint8Array(128);
  const rem = input.length - offset;
  tail.set(input.subarray(offset));
  counter += BigInt(rem);
  compress(tail, counter, true);

  const digest = new Uint8Array(32);
  for (let i = 0; i < 4; i += 1) {
    let w = h[i];
    for (let j = 0; j < 8; j += 1) {
      digest[i * 8 + j] = Number(w & 0xffn);
      w >>= 8n;
    }
  }
  return digest;
}

export function deriveObeliskMlDsa65Address(publicKey: Uint8Array): Uint8Array {
  if (publicKey.length !== MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN) {
    throw new Error(
      `ML-DSA-65 public key must be ${MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN} bytes, got ${publicKey.length}`
    );
  }
  const flagged = new Uint8Array(1 + MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN);
  flagged[0] = MERAK_OBELISK_PQ_MLDSA65_SCHEME_FLAG;
  flagged.set(publicKey, 1);
  return blake2b256(flagged);
}

/** Deterministic Merak asset_id matching `merak::storage::asset_to_entity_id(symbol, index)`. */
export function deriveMerakAssetId(symbol: string, index: bigint | number): string {
  const raw = concatBytes(
    textEncoder.encode('merak:asset:'),
    textEncoder.encode(symbol),
    bcsU256(index)
  );
  return `0x${bytesToHex(blake2b256(raw))}`;
}

export function encodeAllowlistedPublish(expectedSha256: string | Uint8Array): Uint8Array {
  const hash = typeof expectedSha256 === 'string' ? hexToBytes(expectedSha256) : expectedSha256;
  if (hash.length !== 32) throw new Error(`Allowlist SHA-256 must be 32 bytes, got ${hash.length}`);
  return concatBytes(MERAK_OBELISK_PQ_DMV1_PREFIX, Uint8Array.of(0), hash);
}

export function encodeAllowlistedCall(params: {
  module: string;
  function: string;
  sharedObjects?: readonly string[];
  pureArgs?: readonly Uint8Array[];
}): Uint8Array {
  const shared = params.sharedObjects ?? [];
  const pure = params.pureArgs ?? [];
  const sharedParts: Uint8Array[] = [encodeUleb128(shared.length)];
  for (const s of shared) sharedParts.push(bcsBytes(s));
  const pureParts: Uint8Array[] = [encodeUleb128(pure.length)];
  for (const arg of pure) pureParts.push(bcsBytes(arg));
  return concatBytes(
    MERAK_OBELISK_PQ_DMV1_PREFIX,
    Uint8Array.of(1),
    bcsBytes(params.module),
    bcsBytes(params.function),
    ...sharedParts,
    ...pureParts
  );
}

function encodeTxEnvelope(fields: {
  chainId: string;
  sender: Uint8Array;
  nonce: bigint;
  payload: Uint8Array;
  signature: Uint8Array;
  protocolVersion: bigint;
}): Uint8Array {
  return concatBytes(
    bcsBytes(fields.chainId),
    fields.sender,
    bcsU64(fields.nonce),
    bcsBytes(fields.payload),
    bcsBytes(fields.signature),
    bcsU64(fields.protocolVersion)
  );
}

export async function signMerakObeliskPqTransaction(params: {
  chainId: string;
  signer: ObeliskPqMlDsa65Signer;
  nonce: bigint | number;
  payload: Uint8Array;
}): Promise<{ senderHex: string; canonicalBytes: Uint8Array; canonicalHex: string }> {
  const pkBytes = params.signer.getPublicKey().toRawBytes();
  const sender = deriveObeliskMlDsa65Address(pkBytes);
  const nonce = typeof params.nonce === 'bigint' ? params.nonce : BigInt(params.nonce);
  const unsigned = encodeTxEnvelope({
    chainId: params.chainId,
    sender,
    nonce,
    payload: params.payload,
    signature: new Uint8Array(),
    protocolVersion: MERAK_OBELISK_PQ_PROTOCOL_VERSION_MLDSA65
  });
  const nsBytes = textEncoder.encode(MERAK_OBELISK_PQ_TX_NAMESPACE_MLDSA65_V1);
  const signingInput = concatBytes(encodeUleb128(nsBytes.length), nsBytes, unsigned);
  const rawSig = await params.signer.sign(signingInput);
  if (rawSig.length !== MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN) {
    throw new Error(
      `ML-DSA-65 signature must be ${MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN} bytes, got ${rawSig.length}`
    );
  }
  const fullSig = new Uint8Array(
    1 + MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN + MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN
  );
  fullSig[0] = MERAK_OBELISK_PQ_MLDSA65_SCHEME_FLAG;
  fullSig.set(rawSig, 1);
  fullSig.set(pkBytes, 1 + MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN);

  const canonicalBytes = encodeTxEnvelope({
    chainId: params.chainId,
    sender,
    nonce,
    payload: params.payload,
    signature: fullSig,
    protocolVersion: MERAK_OBELISK_PQ_PROTOCOL_VERSION_MLDSA65
  });
  return {
    senderHex: `0x${bytesToHex(sender)}`,
    canonicalBytes,
    canonicalHex: bytesToHex(canonicalBytes)
  };
}

// ─── Merak Obelisk PQ Chain Client ───────────────────────────────────────────

export class MerakObeliskPqClient {
  public readonly rpcUrl: string;
  public readonly chainId: string;
  public readonly signer?: ObeliskPqMlDsa65Signer;
  private readonly fetchImpl: typeof fetch;

  constructor(config: {
    rpcUrl: string;
    chainId?: string;
    signer?: ObeliskPqMlDsa65Signer;
    fetch?: typeof fetch;
  }) {
    this.rpcUrl = config.rpcUrl;
    this.chainId = config.chainId ?? MERAK_OBELISK_PQ_CHAIN_ID;
    this.signer = config.signer;
    this.fetchImpl = config.fetch ?? fetch;
  }

  async rpc<T>(method: string, params: unknown[] = []): Promise<T> {
    const res = await this.fetchImpl(this.rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(20_000)
    });
    if (!res.ok) throw new Error(`Obelisk PQ RPC HTTP ${res.status}`);
    const body = (await res.json()) as { result?: T; error?: { message: string } };
    if (body.error) throw new Error(`Obelisk PQ RPC ${method}: ${body.error.message}`);
    if (!('result' in body)) throw new Error(`Missing Obelisk PQ RPC result for ${method}`);
    return body.result as T;
  }

  getStatus(): Promise<ObeliskPqStatus> {
    return this.rpc<ObeliskPqStatus>('dubhe_getStatus');
  }

  getMoveState(): Promise<Record<string, unknown> | null> {
    return this.rpc<Record<string, unknown> | null>('dubhe_getMoveState');
  }

  getReceipt(digest: string): Promise<ObeliskPqReceipt | null> {
    return this.rpc<ObeliskPqReceipt | null>('dubhe_getReceipt', [digest]);
  }

  verifyFinalityProof(digest: string) {
    return this.rpc<{
      digest: string;
      verified: boolean;
      scheme: string;
      signer_count: number;
    } | null>('dubhe_verifyFinalityProof', [digest]);
  }

  getFinalizedEvents(fromHeight: bigint | number, limit = 32) {
    return this.rpc<{
      chainId: string;
      nextHeight: string;
      events: Record<string, unknown>[];
    }>('dubhe_getFinalizedEvents', [fromHeight.toString(), limit]);
  }

  async getAccountNonce(senderHex?: string): Promise<bigint> {
    const target =
      senderHex ??
      (this.signer
        ? `0x${bytesToHex(deriveObeliskMlDsa65Address(this.signer.getPublicKey().toRawBytes()))}`
        : undefined);
    if (!target) throw new Error('Sender address or ML-DSA-65 signer required');
    const res = await this.rpc<{ sender: string; next_nonce: number }>('dubhe_getAccountNonce', [
      target
    ]);
    return BigInt(res.next_nonce);
  }

  private async submitPayload(
    payload: Uint8Array,
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    const signer = options?.signer ?? this.signer;
    if (!signer) throw new Error('ML-DSA-65 signer is required to submit transactions');
    const senderHex = `0x${bytesToHex(deriveObeliskMlDsa65Address(signer.getPublicKey().toRawBytes()))}`;
    const nonce =
      options?.nonce !== undefined ? BigInt(options.nonce) : await this.getAccountNonce(senderHex);
    const signed = await signMerakObeliskPqTransaction({
      chainId: this.chainId,
      signer,
      nonce,
      payload
    });
    return this.rpc<ObeliskPqReceipt>('dubhe_submitTransaction', [signed.canonicalHex]);
  }

  private async inspectCall(params: {
    module: string;
    function: string;
    sharedObjects?: readonly string[];
    pureArgs?: readonly Uint8Array[];
    sender?: string;
  }): Promise<string[]> {
    const sender =
      params.sender ??
      (this.signer
        ? `0x${bytesToHex(deriveObeliskMlDsa65Address(this.signer.getPublicKey().toRawBytes()))}`
        : `0x${'00'.repeat(32)}`);
    const res = await this.rpc<{ ok: boolean; return_values_hex: string[] }>(
      'dubhe_inspectMoveCall',
      [
        {
          sender,
          module: params.module,
          function: params.function,
          shared_objects: params.sharedObjects ?? ['DappStorage:imm'],
          pure_args_hex: (params.pureArgs ?? []).map((arg) => bytesToHex(arg))
        }
      ]
    );
    if (!res.ok) throw new Error(`Inspect failed for ${params.module}::${params.function}`);
    return res.return_values_hex;
  }

  // ── Package Lifecycle ──────────────────────────────────────────────────────

  publishMerakPackage(
    expectedSha256: string = MERAK_OBELISK_V2_ALLOWLIST_SHA256,
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(encodeAllowlistedPublish(expectedSha256), options);
  }

  runGenesis(options?: ObeliskPqTxOptions): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'genesis',
        function: 'run',
        sharedObjects: ['DappHub:mut', 'Clock']
      }),
      options
    );
  }

  // ── Assets System Writes ───────────────────────────────────────────────────

  createAsset(
    params: {
      name: string;
      symbol: string;
      description?: string;
      decimals?: number;
      iconUrl?: string;
      owner?: string;
      isMintable?: boolean;
      isBurnable?: boolean;
      isFreezable?: boolean;
      isTransferable?: boolean;
      initialSupply?: bigint | number | string;
      recipient?: string;
    },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'assets_system',
        function: 'create_asset',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [
          bcsBytes(params.name),
          bcsBytes(params.symbol),
          bcsBytes(params.description ?? ''),
          bcsU8(params.decimals ?? 9),
          bcsBytes(params.iconUrl ?? ''),
          bcsAddress(params.owner ?? `0x${'00'.repeat(32)}`),
          bcsBool(params.isMintable ?? true),
          bcsBool(params.isBurnable ?? true),
          bcsBool(params.isFreezable ?? true),
          bcsBool(params.isTransferable ?? true),
          bcsU256(params.initialSupply ?? 0n),
          bcsAddress(params.recipient ?? `0x${'00'.repeat(32)}`)
        ]
      }),
      options
    );
  }

  /** Create Soulbound non-transferable `Numeron Rewards` asset on Merak. */
  createNumeronRewardsAsset(
    params: {
      owner: string;
      iconUrl?: string;
      initialSupply?: bigint | number | string;
      recipient?: string;
    },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.createAsset(
      {
        ...NUMERON_REWARDS_DEFAULT_SPEC,
        owner: params.owner,
        iconUrl: params.iconUrl ?? '',
        initialSupply: params.initialSupply ?? 0n,
        recipient: params.recipient ?? `0x${'00'.repeat(32)}`
      },
      options
    );
  }

  mint(
    params: { assetId: string; to: string; amount: bigint | number | string },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'assets_system',
        function: 'mint',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [bcsAddress(params.assetId), bcsAddress(params.to), bcsU256(params.amount)]
      }),
      options
    );
  }

  burn(
    params: { assetId: string; from: string; amount: bigint | number | string },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'assets_system',
        function: 'burn',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [bcsAddress(params.assetId), bcsAddress(params.from), bcsU256(params.amount)]
      }),
      options
    );
  }

  transfer(
    params: { assetId: string; to: string; amount: bigint | number | string },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'assets_system',
        function: 'transfer',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [bcsAddress(params.assetId), bcsAddress(params.to), bcsU256(params.amount)]
      }),
      options
    );
  }

  transferAll(
    params: { assetId: string; to: string },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'assets_system',
        function: 'transfer_all',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [bcsAddress(params.assetId), bcsAddress(params.to)]
      }),
      options
    );
  }

  // ── Assets System Reads ────────────────────────────────────────────────────

  async balanceOf(assetId: string, account: string): Promise<bigint> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'balance_of',
      pureArgs: [bcsAddress(assetId), bcsAddress(account)]
    });
    return decodeBcsU256(raw);
  }

  async supplyOf(assetId: string): Promise<bigint> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'supply_of',
      pureArgs: [bcsAddress(assetId)]
    });
    return decodeBcsU256(raw);
  }

  async holdersOf(assetId: string): Promise<bigint> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'holders_of',
      pureArgs: [bcsAddress(assetId)]
    });
    return decodeBcsU64(raw);
  }

  async ownerOf(assetId: string): Promise<string> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'owner_of',
      pureArgs: [bcsAddress(assetId)]
    });
    return decodeBcsAddress(raw);
  }

  async isTransferable(assetId: string): Promise<boolean> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'is_transferable',
      pureArgs: [bcsAddress(assetId)]
    });
    return decodeBcsBool(raw);
  }

  async nextAssetId(): Promise<bigint> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'next_asset_id'
    });
    return decodeBcsU256(raw);
  }

  async assetIdAt(index: bigint | number): Promise<string> {
    const [raw] = await this.inspectCall({
      module: 'assets_system',
      function: 'asset_id_at',
      pureArgs: [bcsU256(index)]
    });
    return decodeBcsAddress(raw);
  }

  async assetMetadataSummary(assetId: string): Promise<MerakPqAssetSummary> {
    const vals = await this.inspectCall({
      module: 'assets_system',
      function: 'asset_metadata_summary',
      pureArgs: [bcsAddress(assetId)]
    });
    return {
      assetId: normalizeObeliskAddress(assetId),
      name: decodeBcsUtf8Bytes(vals[0]),
      symbol: decodeBcsUtf8Bytes(vals[1]),
      decimals: decodeBcsU8(vals[2]),
      owner: decodeBcsAddress(vals[3]),
      isMintable: decodeBcsBool(vals[4]),
      isBurnable: decodeBcsBool(vals[5]),
      isFreezable: decodeBcsBool(vals[6]),
      isTransferable: decodeBcsBool(vals[7])
    };
  }

  async listAllAssets(): Promise<MerakPqAssetSummary[]> {
    const count = Number(await this.nextAssetId());
    const out: MerakPqAssetSummary[] = [];
    for (let i = 0; i < count; i += 1) {
      const assetId = await this.assetIdAt(i);
      const [summary, supply, holders] = await Promise.all([
        this.assetMetadataSummary(assetId),
        this.supplyOf(assetId),
        this.holdersOf(assetId)
      ]);
      out.push({ ...summary, index: i, supply, holders });
    }
    return out;
  }

  // ── DEX System Writes & Reads ──────────────────────────────────────────────

  createPool(
    params: { assetA: string; assetB: string },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'dex_system',
        function: 'create_pool',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [bcsAddress(params.assetA), bcsAddress(params.assetB)]
      }),
      options
    );
  }

  addLiquidity(
    params: {
      assetA: string;
      assetB: string;
      amountADesired: bigint | number | string;
      amountBDesired: bigint | number | string;
      amountAMin?: bigint | number | string;
      amountBMin?: bigint | number | string;
      to?: string;
    },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'dex_system',
        function: 'add_liquidity',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [
          bcsAddress(params.assetA),
          bcsAddress(params.assetB),
          bcsU256(params.amountADesired),
          bcsU256(params.amountBDesired),
          bcsU256(params.amountAMin ?? 0n),
          bcsU256(params.amountBMin ?? 0n),
          bcsAddress(params.to ?? `0x${'00'.repeat(32)}`)
        ]
      }),
      options
    );
  }

  removeLiquidity(
    params: {
      assetA: string;
      assetB: string;
      liquidity: bigint | number | string;
      amountAMin?: bigint | number | string;
      amountBMin?: bigint | number | string;
      to?: string;
    },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'dex_system',
        function: 'remove_liquidity',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [
          bcsAddress(params.assetA),
          bcsAddress(params.assetB),
          bcsU256(params.liquidity),
          bcsU256(params.amountAMin ?? 0n),
          bcsU256(params.amountBMin ?? 0n),
          bcsAddress(params.to ?? `0x${'00'.repeat(32)}`)
        ]
      }),
      options
    );
  }

  swapExactTokensForTokens(
    params: {
      amountIn: bigint | number | string;
      amountOutMin?: bigint | number | string;
      path: readonly string[];
      to?: string;
    },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'dex_system',
        function: 'swap_exact_tokens_for_tokens',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [
          bcsU256(params.amountIn),
          bcsU256(params.amountOutMin ?? 0n),
          bcsVectorAddress(params.path),
          bcsAddress(params.to ?? `0x${'00'.repeat(32)}`)
        ]
      }),
      options
    );
  }

  swapTokensForExactTokens(
    params: {
      amountOut: bigint | number | string;
      amountInMax: bigint | number | string;
      path: readonly string[];
      to?: string;
    },
    options?: ObeliskPqTxOptions
  ): Promise<ObeliskPqReceipt> {
    return this.submitPayload(
      encodeAllowlistedCall({
        module: 'dex_system',
        function: 'swap_tokens_for_exact_tokens',
        sharedObjects: ['DappStorage:mut'],
        pureArgs: [
          bcsU256(params.amountOut),
          bcsU256(params.amountInMax),
          bcsVectorAddress(params.path),
          bcsAddress(params.to ?? `0x${'00'.repeat(32)}`)
        ]
      }),
      options
    );
  }

  async getReserves(assetA: string, assetB: string): Promise<{ reserveA: bigint; reserveB: bigint }> {
    const [rA, rB] = await this.inspectCall({
      module: 'dex_system',
      function: 'get_reserves',
      pureArgs: [bcsAddress(assetA), bcsAddress(assetB)]
    });
    return { reserveA: decodeBcsU256(rA), reserveB: decodeBcsU256(rB) };
  }

  async getAmountsOut(amountIn: bigint | number | string, path: readonly string[]): Promise<bigint[]> {
    const [raw] = await this.inspectCall({
      module: 'dex_system',
      function: 'get_amounts_out',
      pureArgs: [bcsU256(amountIn), bcsVectorAddress(path)]
    });
    return decodeBcsVectorU256(raw);
  }

  async getAmountsIn(amountOut: bigint | number | string, path: readonly string[]): Promise<bigint[]> {
    const [raw] = await this.inspectCall({
      module: 'dex_system',
      function: 'get_amounts_in',
      pureArgs: [bcsU256(amountOut), bcsVectorAddress(path)]
    });
    return decodeBcsVectorU256(raw);
  }

  async poolLpAsset(assetA: string, assetB: string): Promise<string> {
    const [raw] = await this.inspectCall({
      module: 'dex_system',
      function: 'pool_lp_asset',
      pureArgs: [bcsAddress(assetA), bcsAddress(assetB)]
    });
    return decodeBcsAddress(raw);
  }
}
