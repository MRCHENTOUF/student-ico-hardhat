import { BrowserProvider } from 'ethers'
import type { Eip1193Provider } from 'ethers'

type WalletEvent =
  | 'accountsChanged'
  | 'chainChanged'
  | 'disconnect'
  | 'connect'

interface WalletProvider extends Eip1193Provider {
  on?: (event: WalletEvent, listener: () => void) => void
  removeListener?: (event: WalletEvent, listener: () => void) => void
}

declare global {
  interface Window {
    ethereum?: WalletProvider
  }
}

// Sepolia Network

export const SEPOLIA_CHAIN_ID = 11155111n

// 1. Connect Wallet

export async function connectWallet() {

  if (!window.ethereum) {
    throw new Error('Please install MetaMask.')
  }

  const provider = new BrowserProvider(window.ethereum)

  await provider.send('eth_requestAccounts', [])

  const signer = await provider.getSigner()

  const address = await signer.getAddress()

  return { provider, signer, address }
}

// 2. Get Already Connected Wallet

export async function getConnectedWallet() {

  if (!window.ethereum) return null

  const provider = new BrowserProvider(window.ethereum)

  const accounts: string[] = await provider.send(
    'eth_accounts',
    []
  )

  if (accounts.length === 0) return null

  return {
    provider,
    address: accounts[0]
  }
}

// 3. Check Sepolia Network

export async function isSepoliaNetwork() {

  if (!window.ethereum) return false

  const provider = new BrowserProvider(window.ethereum)

  const network = await provider.getNetwork()

  return network.chainId === SEPOLIA_CHAIN_ID
}

// 4. Switch to Sepolia

export async function switchToSepolia() {

  if (!window.ethereum) {
    throw new Error('Please install MetaMask.')
  }

  await window.ethereum.request({
    method: 'wallet_switchEthereumChain',
    params: [
      {
        chainId: '0xaa36a7'
      }
    ]
  })
}

// 5. Listen to Wallet Changes

export function listenToWalletChanges(
  onChange: () => void
) {

  const ethereum = window.ethereum

  if (!ethereum?.on || !ethereum.removeListener) {
    return () => {}
  }

  ethereum.on('accountsChanged', onChange)
  ethereum.on('chainChanged', onChange)
  ethereum.on('disconnect', onChange)
  ethereum.on('connect', onChange)

  return () => {

    ethereum.removeListener?.('accountsChanged', onChange)
    ethereum.removeListener?.('chainChanged', onChange)
    ethereum.removeListener?.('disconnect', onChange)
    ethereum.removeListener?.('connect', onChange)

  }
}