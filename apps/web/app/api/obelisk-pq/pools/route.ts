import { NextRequest, NextResponse } from 'next/server';
import {
  MERAK_OBELISK_PQ_CHAIN_ID,
  MerakObeliskPqClient,
  normalizeObeliskAddress
} from '@0xobelisk/merak-sdk';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const rpcUrl = process.env.OBELISK_PQ_RPC_URL;
    if (!rpcUrl) {
      return NextResponse.json(
        { success: false, error: 'OBELISK_PQ_RPC_URL is not configured' },
        { status: 503 }
      );
    }
    const assetA = request.nextUrl.searchParams.get('assetA')?.trim();
    const assetB = request.nextUrl.searchParams.get('assetB')?.trim();
    const amountIn = request.nextUrl.searchParams.get('amountIn')?.trim();
    if (!assetA || !assetB) {
      return NextResponse.json(
        { success: false, error: 'assetA and assetB query parameters are required' },
        { status: 400 }
      );
    }
    const normA = normalizeObeliskAddress(assetA);
    const normB = normalizeObeliskAddress(assetB);
    const client = new MerakObeliskPqClient({
      rpcUrl,
      chainId: process.env.OBELISK_PQ_CHAIN_ID || MERAK_OBELISK_PQ_CHAIN_ID
    });
    const [{ reserveA, reserveB }, lpAssetId] = await Promise.all([
      client.getReserves(normA, normB),
      client.poolLpAsset(normA, normB)
    ]);
    let quoteOut: string | undefined;
    if (amountIn) {
      const amounts = await client.getAmountsOut(BigInt(amountIn), [normA, normB]);
      quoteOut = amounts[amounts.length - 1]?.toString();
    }
    return NextResponse.json({
      success: true,
      chainId: client.chainId,
      assetA: normA,
      assetB: normB,
      lpAssetId,
      reserveA: reserveA.toString(),
      reserveB: reserveB.toString(),
      ...(quoteOut !== undefined ? { amountIn, quoteOut } : {})
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
