import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MERAK_OBELISK_PQ_CHAIN_ID,
  MERAK_OBELISK_PQ_DMV1_PREFIX,
  MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN,
  MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN,
  MERAK_OBELISK_V2_ALLOWLIST_SHA256,
  MerakObeliskPqClient,
  bcsAddress,
  bcsBool,
  bcsBytes,
  bcsU256,
  bcsU64,
  bcsU8,
  blake2b256,
  bytesToHex,
  decodeBcsAddress,
  decodeBcsBool,
  decodeBcsU256,
  decodeBcsU64,
  decodeBcsU8,
  decodeBcsUtf8Bytes,
  deriveMerakAssetId,
  deriveObeliskMlDsa65Address,
  encodeAllowlistedCall,
  encodeAllowlistedPublish
} from '../../src/obeliskPq.ts';

test('blake2b256 matches RFC 7693 test vectors', () => {
  // BLAKE2b-256("") = 0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8
  assert.equal(
    bytesToHex(blake2b256(new Uint8Array())),
    '0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8'
  );
  // BLAKE2b-256("abc") = bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319
  assert.equal(
    bytesToHex(blake2b256(new TextEncoder().encode('abc'))),
    'bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319'
  );
});

test('BCS primitive encoders and decoders round-trip cleanly', () => {
  assert.equal(decodeBcsBool(bytesToHex(bcsBool(true))), true);
  assert.equal(decodeBcsBool(bytesToHex(bcsBool(false))), false);
  assert.equal(decodeBcsU8(bytesToHex(bcsU8(9))), 9);
  assert.equal(decodeBcsU64(bytesToHex(bcsU64(0x123456789abcdef0n))), 0x123456789abcdef0n);
  const big = (1n << 200n) + 9876543210n;
  assert.equal(decodeBcsU256(bytesToHex(bcsU256(big))), big);
  const addr = `0x${'ab'.repeat(32)}`;
  assert.equal(decodeBcsAddress(bytesToHex(bcsAddress(addr))), addr);
  assert.equal(decodeBcsUtf8Bytes(bytesToHex(bcsBytes('Numeron Rewards'))), 'Numeron Rewards');
});

test('AllowlistedMove Publish and Call encoding use DMV1 prefix', () => {
  const pub = encodeAllowlistedPublish(MERAK_OBELISK_V2_ALLOWLIST_SHA256);
  assert.deepEqual(pub.slice(0, 5), MERAK_OBELISK_PQ_DMV1_PREFIX);
  assert.equal(pub[5], 0);
  assert.equal(bytesToHex(pub.slice(6)), MERAK_OBELISK_V2_ALLOWLIST_SHA256);

  const call = encodeAllowlistedCall({
    module: 'assets_system',
    function: 'mint',
    sharedObjects: ['DappStorage:mut'],
    pureArgs: [bcsAddress(`0x${'11'.repeat(32)}`), bcsAddress(`0x${'22'.repeat(32)}`), bcsU256(100n)]
  });
  assert.deepEqual(call.slice(0, 5), MERAK_OBELISK_PQ_DMV1_PREFIX);
  assert.equal(call[5], 1);
});

test('MerakObeliskPqClient signs ML-DSA-65 Numeron Rewards mint and queries metadata', async () => {
  const fakePk = new Uint8Array(MERAK_OBELISK_PQ_MLDSA65_PUBLIC_KEY_LEN).fill(0x42);
  const fakeSig = new Uint8Array(MERAK_OBELISK_PQ_MLDSA65_SIGNATURE_LEN).fill(0x99);
  const expectedSender = `0x${bytesToHex(deriveObeliskMlDsa65Address(fakePk))}`;
  const nrewAssetId = deriveMerakAssetId('NREW', 0n);

  const rpcCalls: string[] = [];
  const mockFetch: typeof fetch = async (_url, init) => {
    const req = JSON.parse(String(init?.body)) as { method: string; params: unknown[] };
    rpcCalls.push(req.method);
    if (req.method === 'dubhe_getAccountNonce') {
      return new Response(
        JSON.stringify({ jsonrpc: '2.0', id: 1, result: { sender: expectedSender, next_nonce: 3 } })
      );
    }
    if (req.method === 'dubhe_submitTransaction') {
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          result: {
            chain_id: MERAK_OBELISK_PQ_CHAIN_ID,
            digest: 'aa'.repeat(32),
            height: 4,
            success: true,
            event_count: 2,
            post_state_root: 'bb'.repeat(32),
            signer_count: 3,
            block_bcs_hex: '',
            finality_proof: {
              scheme: 'mldsa65-simplex-3of4-v1',
              consensus_namespace: 'DUBHE_CHAIN_CONSENSUS_V0',
              epoch: 0,
              view: 4,
              parent_view: 3,
              block_digest: 'cc'.repeat(32),
              proposal_hex: '',
              signer_count: 3,
              signer_indices: [0, 1, 2],
              signatures_hex: [],
              certificate_hex: ''
            }
          }
        })
      );
    }
    if (req.method === 'dubhe_inspectMoveCall') {
      const arg = req.params[0] as { function: string };
      if (arg.function === 'next_asset_id') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { ok: true, return_values_hex: [bytesToHex(bcsU256(1n))] }
          })
        );
      }
      if (arg.function === 'asset_id_at') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { ok: true, return_values_hex: [bytesToHex(bcsAddress(nrewAssetId))] }
          })
        );
      }
      if (arg.function === 'asset_metadata_summary') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: {
              ok: true,
              return_values_hex: [
                bytesToHex(bcsBytes('Numeron Rewards')),
                bytesToHex(bcsBytes('NREW')),
                bytesToHex(bcsU8(0)),
                bytesToHex(bcsAddress(expectedSender)),
                bytesToHex(bcsBool(true)),
                bytesToHex(bcsBool(true)),
                bytesToHex(bcsBool(true)),
                bytesToHex(bcsBool(false))
              ]
            }
          })
        );
      }
      if (arg.function === 'supply_of') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { ok: true, return_values_hex: [bytesToHex(bcsU256(250n))] }
          })
        );
      }
      if (arg.function === 'holders_of') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            result: { ok: true, return_values_hex: [bytesToHex(bcsU64(1n))] }
          })
        );
      }
    }
    throw new Error(`Unexpected RPC call: ${req.method}`);
  };

  const client = new MerakObeliskPqClient({
    rpcUrl: 'http://127.0.0.1:8545',
    signer: {
      getPublicKey: () => ({ toRawBytes: () => fakePk }),
      sign: () => fakeSig
    },
    fetch: mockFetch
  });

  const receipt = await client.mint({
    assetId: nrewAssetId,
    to: `0x${'33'.repeat(32)}`,
    amount: 250n
  });
  assert.equal(receipt.success, true);
  assert.equal(receipt.height, 4);

  const assets = await client.listAllAssets();
  assert.equal(assets.length, 1);
  assert.equal(assets[0].name, 'Numeron Rewards');
  assert.equal(assets[0].symbol, 'NREW');
  assert.equal(assets[0].isTransferable, false);
  assert.equal(assets[0].supply, 250n);
  assert.equal(assets[0].holders, 1n);
  assert.ok(rpcCalls.includes('dubhe_getAccountNonce'));
  assert.ok(rpcCalls.includes('dubhe_submitTransaction'));
});
