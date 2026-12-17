import Link from 'next/link';
import React, { useEffect } from 'react';
import { ConnectButton, useCurrentWallet } from '@mysten/dapp-kit';
import Image from 'next/image';
import { IndexerSettings } from './settings/indexer-settings';
import { WalletMenu } from './wallet/wallet-menu';

export default function Header() {
  const { currentWallet, connectionStatus } = useCurrentWallet();

  return (
    <header data-rec="nav.bar" className="flex items-center justify-between px-4 py-3 bg-transparent border-b border-gray-200">
      <div className="flex items-center space-x-4">
        <div data-rec="nav.brand" className="flex items-center space-x-2">
          <Image src="/merak-logo.svg" alt="Merak Logo" width={120} height={30} priority />
        </div>
        <span className="text-xs bg-blue-100 text-blue-500 px-2 py-1 rounded-full">Testnet</span>
      </div>
      <nav className="hidden md:flex items-center space-x-6">
        <Link href="/wrap" data-rec="nav.wrap" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Wrap
        </Link>
        <Link href="/swap/0/1" data-rec="nav.swap" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Swap
        </Link>
        <Link href="/pool" data-rec="nav.pool" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Pool
        </Link>
        <Link href="/positions" data-rec="nav.positions" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Positions
        </Link>
        <Link href="/assets" data-rec="nav.assets" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Assets
        </Link>
        <Link href="/portfolio" data-rec="nav.portfolio" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Portfolio
        </Link>
        <Link href="/bridge" data-rec="nav.bridge" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Bridge
        </Link>
        <Link
          href="https://merak-docs.obelisk.build/"
          className="text-sm font-medium text-gray-600 hover:text-blue-500"
        >
          Docs
        </Link>
        {/* <Link href="/create" className="text-sm font-medium text-gray-600 hover:text-blue-500">
          Create Token
        </Link> */}
      </nav>
      <div className="flex items-center space-x-4">
        {currentWallet ? (
          <>
            <WalletMenu address={currentWallet.accounts[0].address} />
            <IndexerSettings />
          </>
        ) : (
          <ConnectButton className="bg-blue-500 hover:bg-blue-600 text-white font-medium py-2 px-4 rounded-full" />
        )}
      </div>
    </header>
  );
}
