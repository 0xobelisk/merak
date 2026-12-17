'use client';

import { createNetworkConfig, SuiClientProvider, WalletProvider } from '@mysten/dapp-kit';
import { getFullnodeUrl } from '@mysten/sui/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import { Provider } from 'jotai';
import { NETWORK } from '@/app/chain/config';
import { EnokiFlowProvider } from '@mysten/enoki/react';
import Header from '@/app/components/header';
import React, { useEffect } from 'react';
import AppWrapper from '@/app/wrapper';
import { usePathname, useRouter } from 'next/navigation';
import { installRecordDirector } from '@/app/lib/record-channel';

const { networkConfig } = createNetworkConfig({
  localnet: { url: getFullnodeUrl('localnet') },
  devnet: { url: getFullnodeUrl('devnet') },
  testnet: { url: getFullnodeUrl('testnet') },
  mainnet: { url: getFullnodeUrl('mainnet') }
});

const queryClient = new QueryClient();

function ProvidersContent({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isPreMainnetPage = pathname === '/pre-mainnet';

  useEffect(() => {
    return installRecordDirector({
      product: 'merak',
      enabledByEnv: process.env.NEXT_PUBLIC_RECORD_CHANNEL === 'true',
      navigate: (path) => {
        router.push(path);
        return true;
      },
      getRoute: () => pathname || '/',
      getState: () => ({ network: NETWORK }),
    });
  }, [router, pathname]);

  return (
    <div>
      {!isPreMainnetPage && <Header />}
      <AppWrapper>{children}</AppWrapper>
    </div>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Provider>
      <QueryClientProvider client={queryClient}>
        <SuiClientProvider networks={networkConfig} defaultNetwork={NETWORK}>
          <WalletProvider
            autoConnect={true}
            preferredWallets={['Sui Wallet', 'Sui Wallet (Sui Wallet)']}
          >
            {/* <EnokiFlowProvider apiKey="enoki_public_7278cc47e76ec32331cf1f8fc83a4b1a"> */}
            <Toaster />
            <ProvidersContent>{children}</ProvidersContent>
            {/* </EnokiFlowProvider> */}
          </WalletProvider>
        </SuiClientProvider>
      </QueryClientProvider>
    </Provider>
  );
}
