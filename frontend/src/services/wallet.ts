import { BrowserProvider } from 'ethers'
import type { Eip1193Provider } from 'ethers'

declare global {
  interface Window {
    ethereum?: Eip1193Provider
  }
}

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