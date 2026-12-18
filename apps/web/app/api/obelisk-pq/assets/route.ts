import { NextRequest, NextResponse } from 'next/server';
import {
  MERAK_OBELISK_PQ_CHAIN_ID,
  MerakObeliskPqClient,
  normalizeObeliskAddress
} from '@0xobelisk/merak-sdk';

export const dynamic = 'force-dynamic';

function createObeliskPqMerakClient() {
  const rpcUrl = process.env.OBELISK_PQ_RPC_URL;
  if (!rpcUrl) {
    throw new Error('OBELISK_PQ_RPC_URL is not configured');
  }
  return new MerakObeliskPqClient({
    rpcUrl,
    chainId: process.env.OBELISK_PQ_CHAIN_ID || MERAK_OBELISK_PQ_CHAIN_ID
  });
}

export async function GET(request: NextRequest) {
  try {
    const client = createObeliskPqMerakClient();
    const accountParam = request.nextUrl.searchParams.get('account')?.trim();
    const account = accountParam ? normalizeObeliskAddress(accountParam) : undefined;
    const [status, assets] = await Promise.all([client.getStatus(), client.listAllAssets()]);
    const data = await Promise.all(
      assets.map(async (asset) => {
        const balance = account ? await client.balanceOf(asset.assetId, account) : undefined;
        return {
          ...asset,
          supply: asset.supply?.toString() ?? '0',
          holders: asset.holders?.toString() ?? '0',
          ...(balance !== undefined ? { balance: balance.toString() } : {}),
          soulbound: !asset.isTransferable
        };
      })
    );
    return NextResponse.json({
      success: true,
      chainId: status.chain_id,
      height: status.height,
      postStateRoot: status.post_state_root,
      allowlistSha256: status.move_worker_allowlist_sha256 ?? null,
      count: data.length,
      data
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
