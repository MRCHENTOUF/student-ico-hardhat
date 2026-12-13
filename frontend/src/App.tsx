import { useState } from 'react'
import { BrowserProvider } from 'ethers'
import Navbar from './components/Navbar'
import Hero from './components/Hero'
import FeaturedProjects from './components/FeaturedProjects'
import BuyToken from './components/BuyToken'
import Dashboard from './components/Dashboard'

import { connectWallet } from './services/wallet'
import {
  getWalletBalances,
  getICOStats,
  buySTC
} from './services/blockchain'

function App() {

  const [address, setAddress] = useState('')
  const [ethBalance, setEthBalance] = useState<string | null>(null)
  const [stcBalance, setStcBalance] = useState<string | null>(null)

  const [icoStats, setIcoStats] = useState<{
    totalSupply: string
    tokensSold: string
    tokenPrice: string
    availableTokens: string
  } | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleConnect() {

    setLoading(true)
    setError('')
    setAddress('')
    setEthBalance(null)
    setStcBalance(null)
    setIcoStats(null)

    try {

      const wallet = await connectWallet()

      const balances = await getWalletBalances(
        wallet.provider,
        wallet.address
      )

      setAddress(wallet.address)
      setEthBalance(balances.ethBalance)
      setStcBalance(balances.stcBalance)

      const stats = await getICOStats(wallet.provider)

      setIcoStats(stats)

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load blockchain data.'
      )

    } finally {

      setLoading(false)

    }
  }
async function handleBuy(amount: number) {

  if (!address || !window.ethereum) {
    throw new Error("Please connect your wallet.")
  }

  const provider = new BrowserProvider(window.ethereum)

  // Purchase STC
  const hash = await buySTC(provider, amount, address)

  // Refresh blockchain data
  try {

    const balances = await getWalletBalances(provider, address)

    setEthBalance(balances.ethBalance)
    setStcBalance(balances.stcBalance)

    const stats = await getICOStats(provider)

    setIcoStats(stats)

  } catch {
    setError("Purchase confirmed, but data refresh failed.")
  }

  return hash
}
  return (
    <div className="min-h-screen bg-slate-50">

      <Navbar
        address={address}
        loading={loading}
        error={error}
        onConnect={handleConnect}
      />

      <main id="home">

        <Hero stats={icoStats} />

        <FeaturedProjects />

        <BuyToken
          address={address}
          tokenPrice={icoStats?.tokenPrice ?? null}
          availableTokens={icoStats?.availableTokens ?? null}
          onBuy={handleBuy}
        />

        <Dashboard
          address={address}
          ethBalance={ethBalance}
          stcBalance={stcBalance}
        />

      </main>

    </div>
  )
}

export default App