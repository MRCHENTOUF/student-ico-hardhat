import { useState, useEffect, useCallback, useRef } from 'react'
import { BrowserProvider } from 'ethers'

// Components
import Navbar from './components/Navbar'
import Hero from './components/Hero'
import FeaturedProjects from './components/FeaturedProjects'
import MilestoneBuilder from './components/MilestoneBuilder'
import ProjectAssistant from './components/ProjectAssistant'
import MilestoneProjects from './components/MilestoneProjects'
import { createV2Project, fundV2Project } from './services/crowdfundingV2'
import type { MilestoneInput } from './services/crowdfundingV2'
import BuyToken from './components/BuyToken'
import Dashboard from './components/Dashboard'
import MyProjects from './components/MyProjects'
import TransactionHistory from './components/TransactionHistory'

// Wallet Services
import {
  connectWallet,
  getConnectedWallet,
  listenToWalletChanges,
  switchToSepolia,
  SEPOLIA_CHAIN_ID
} from './services/wallet'

// Blockchain Services
import {
  getWalletBalances,
  getICOStats,
  buySTC,
  getTransactionHistory
} from './services/blockchain'

import type { PurchaseTransaction } from './services/blockchain'

// Crowdfunding Services
import {
  fundProject,
  claimFunds,
  refund
} from './services/crowdfunding'

function App() {

  // Wallet States

  const [address, setAddress] = useState('')
  const [ethBalance, setEthBalance] = useState<string | null>(null)
  const [stcBalance, setStcBalance] = useState<string | null>(null)
  const [wrongNetwork, setWrongNetwork] = useState(false)

  // Crowdfunding States

  const [projectsVersion, setProjectsVersion] = useState(0)

  // ICO States

  const [icoStats, setIcoStats] = useState<{
    totalSupply: string
    tokensSold: string
    tokenPrice: string
    availableTokens: string
  } | null>(null)

  // Application States

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Transaction History States

  const [transactions, setTransactions] =
    useState<PurchaseTransaction[]>([])

  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [historyVersion, setHistoryVersion] = useState(0)

  const sessionRef = useRef(0)

  const disconnectedRef = useRef(
    localStorage.getItem('studentlaunch-disconnected') === 'true'
  )

  // Clear Wallet Data

  const clearWallet = useCallback(() => {

    setAddress('')
    setEthBalance(null)
    setStcBalance(null)
    setIcoStats(null)
    setTransactions([])
    setHistoryError('')
    setHistoryLoading(false)
    setWrongNetwork(false)

  }, [])

  // Synchronize Wallet

  const syncWallet = useCallback(async () => {

    const session = ++sessionRef.current

    clearWallet()
    setError('')

    if (disconnectedRef.current) {
      setLoading(false)
      return
    }

    setLoading(true)

    try {

      const wallet = await getConnectedWallet()

      if (session !== sessionRef.current) return

      if (!wallet) return

      const network = await wallet.provider.getNetwork()

      if (session !== sessionRef.current) return

      if (network.chainId !== SEPOLIA_CHAIN_ID) {

        setWrongNetwork(true)
        setError('Please switch to Sepolia network.')

        return
      }

      const [balances, stats] = await Promise.all([

        getWalletBalances(wallet.provider, wallet.address),

        getICOStats(wallet.provider)

      ])

      if (session !== sessionRef.current) return

      setAddress(wallet.address)
      setEthBalance(balances.ethBalance)
      setStcBalance(balances.stcBalance)
      setIcoStats(stats)

      setHistoryVersion(previous => previous + 1)

      setProjectsVersion(previous => previous + 1)

    } catch (err) {

      if (session === sessionRef.current) {

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to synchronize wallet.'
        )

      }

    } finally {

      if (session === sessionRef.current) {
        setLoading(false)
      }

    }

  }, [clearWallet])

  // Connect Wallet

  async function handleConnect() {

    disconnectedRef.current = false

    localStorage.removeItem('studentlaunch-disconnected')

    const session = ++sessionRef.current

    setLoading(true)
    setError('')

    try {

      await connectWallet()

      await syncWallet()

    } catch (err) {

      if (session === sessionRef.current) {

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to connect wallet.'
        )

        setLoading(false)

      }

    }

  }

  // Disconnect Wallet

  function handleDisconnect() {

    disconnectedRef.current = true

    localStorage.setItem('studentlaunch-disconnected', 'true')

    sessionRef.current += 1

    clearWallet()

    setLoading(false)
    setError('')

  }

  // Switch to Sepolia

  async function handleSwitchNetwork() {

    setLoading(true)
    setError('')

    try {

      await switchToSepolia()

      await syncWallet()

    } catch (err) {

      if (!disconnectedRef.current) {

        setError(
          err instanceof Error
            ? err.message
            : 'Unable to switch network.'
        )

        setLoading(false)

      }

    }

  }

  // Auto Reconnect and Wallet Events

  useEffect(() => {

    const unsubscribe = listenToWalletChanges(() => {
      void syncWallet()
    })

    void syncWallet()

    return () => {
      sessionRef.current += 1
      unsubscribe()
    }

  }, [syncWallet])

  // Buy StudentCoin

  async function handleBuy(amount: number) {

    if (!address || !window.ethereum || wrongNetwork) {
      throw new Error('Connect your wallet on Sepolia.')
    }

    const session = sessionRef.current

    setError('')

    const provider = new BrowserProvider(window.ethereum)

    const hash = await buySTC(provider, amount, address)

    if (session !== sessionRef.current) {
      return hash
    }

    setHistoryVersion(previous => previous + 1)

    try {

      const [balances, stats] = await Promise.all([

        getWalletBalances(provider, address),

        getICOStats(provider)

      ])

      if (session === sessionRef.current) {

        setEthBalance(balances.ethBalance)
        setStcBalance(balances.stcBalance)
        setIcoStats(stats)

      }

    } catch {

      if (session === sessionRef.current) {
        setError('Purchase confirmed, but data refresh failed.')
      }

    }

    return hash

  }

  // Create a V2 project with a milestone plan
  async function handleCreateV2Project(
    title: string, description: string, goal: string,
    durationDays: number, plan: MilestoneInput[]
  ) {
    if (!address || !window.ethereum || wrongNetwork) {
      throw new Error('Connect your wallet on Sepolia.')
    }
    const session = sessionRef.current
    const provider = new BrowserProvider(window.ethereum)
    const hash = await createV2Project(provider, address, title, description, goal, durationDays, plan)
    if (session === sessionRef.current) {
      setProjectsVersion(previous => previous + 1)
      try {
        const balances = await getWalletBalances(provider, address)
        if (session === sessionRef.current) {
          setEthBalance(balances.ethBalance)
          setStcBalance(balances.stcBalance)
        }
      } catch {
        if (session === sessionRef.current) setError('V2 project created, but balance refresh failed.')
      }
    }
    return hash
  }

  // Fund a V2 project without changing the V1 funding flow.
  async function handleFundV2Project(projectId: bigint, amount: string) {
    if (!address || !window.ethereum || wrongNetwork) {
      throw new Error('Connect your wallet on Sepolia.')
    }
    const session = sessionRef.current
    const provider = new BrowserProvider(window.ethereum)
    const hash = await fundV2Project(provider, address, projectId, amount)
    if (session === sessionRef.current) {
      setProjectsVersion(previous => previous + 1)
      try {
        const balances = await getWalletBalances(provider, address)
        if (session === sessionRef.current) {
          setEthBalance(balances.ethBalance)
          setStcBalance(balances.stcBalance)
        }
      } catch {
        if (session === sessionRef.current) setError('V2 funding confirmed, but balance refresh failed.')
      }
    }
    return hash
  }

  // Refresh the connected wallet after confirmed V2 milestone transactions.
  // Never report a confirmed transaction as failed just because a read failed.
  async function refreshV2WalletBalances() {
    const session = sessionRef.current
    if (disconnectedRef.current || !address || wrongNetwork) return
    // Refresh the unified project dashboard as well as wallet balances.
    setProjectsVersion(previous => previous + 1)
    try {
      const wallet = await getConnectedWallet()
      if (session !== sessionRef.current || !wallet ||
          wallet.address.toLowerCase() !== address.toLowerCase()) return
      const network = await wallet.provider.getNetwork()
      if (session !== sessionRef.current || network.chainId !== SEPOLIA_CHAIN_ID) return
      const balances = await getWalletBalances(wallet.provider, wallet.address)
      if (session === sessionRef.current) {
        setEthBalance(balances.ethBalance)
        setStcBalance(balances.stcBalance)
      }
    } catch {
      if (session === sessionRef.current) {
        setError('V2 transaction confirmed, but balance refresh failed. Reconnect to refresh.')
      }
    }
  }

  // Fund Crowdfunding Project

  async function handleFundProject(
    projectId: number,
    amount: string
  ) {
    if (!address || !window.ethereum || wrongNetwork) {
      throw new Error('Connect your wallet on Sepolia.')
    }

    const session = sessionRef.current
    setError('')

    const provider = new BrowserProvider(window.ethereum)

    const hash = await fundProject(
      provider,
      address,
      projectId,
      amount
    )

    // Refresh project funding progress
    setProjectsVersion(previous => previous + 1)

    if (session !== sessionRef.current) {
      return hash
    }

    // Refresh wallet balance
    try {
      const balances = await getWalletBalances(provider, address)

      if (session === sessionRef.current) {
        setEthBalance(balances.ethBalance)
        setStcBalance(balances.stcBalance)
      }
    } catch {
      if (session === sessionRef.current) {
        setError('Funding confirmed, but balance refresh failed.')
      }
    }

    return hash
  }

  // Claim or refund project funds

  async function handleProjectAction(
    projectId: number,
    action: 'claim' | 'refund'
  ): Promise<string> {
    if (!address || !window.ethereum || wrongNetwork) {
      throw new Error('Connect your wallet on Sepolia.')
    }

    const session = sessionRef.current
    setError('')

    const provider = new BrowserProvider(window.ethereum)

    const hash = action === 'claim'
      ? await claimFunds(provider, address, projectId)
      : await refund(provider, address, projectId)

    // Refresh projects and the connected wallet after confirmation.
    setProjectsVersion(previous => previous + 1)

    if (session !== sessionRef.current) return hash

    try {
      const balances = await getWalletBalances(provider, address)

      if (session === sessionRef.current) {
        setEthBalance(balances.ethBalance)
        setStcBalance(balances.stcBalance)
      }
    } catch {
      if (session === sessionRef.current) {
        setError('Transaction confirmed, but balance refresh failed.')
      }
    }

    return hash
  }

  function handleClaimFunds(projectId: number) {
    return handleProjectAction(projectId, 'claim')
  }

  function handleRefund(projectId: number) {
    return handleProjectAction(projectId, 'refund')
  }

  // Load Transaction History

  useEffect(() => {

    let cancelled = false

    const session = sessionRef.current

    async function loadHistory() {

      setTransactions([])
      setHistoryError('')
      setHistoryLoading(false)

      if (!address || !window.ethereum) return

      setHistoryLoading(true)

      try {

        const provider = new BrowserProvider(window.ethereum)

        const history = await getTransactionHistory(
          provider,
          address
        )

        if (!cancelled && session === sessionRef.current) {

          setTransactions(history)

        }

      } catch (err) {

        if (!cancelled && session === sessionRef.current) {

          setHistoryError(
            err instanceof Error
              ? err.message
              : 'Unable to load transaction history.'
          )

        }

      } finally {

        if (!cancelled && session === sessionRef.current) {

          setHistoryLoading(false)

        }

      }

    }

    void loadHistory()

    return () => {
      cancelled = true
    }

  }, [address, historyVersion])

  // Application Interface

  return (

    <div className="min-h-screen bg-slate-50">

      <Navbar
        address={address}
        loading={loading}
        error={error}
        wrongNetwork={wrongNetwork}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onSwitchNetwork={handleSwitchNetwork}
      />

      <main id="home">

        <Hero stats={icoStats} />

        {/* Preserve older Navbar/Hero anchors while routing them to V2. */}
        <div id="projects" className="scroll-mt-24">
          <MilestoneProjects
            key={`projects-v2-${address}-${wrongNetwork}`}
            address={wrongNetwork ? '' : address}
            refreshVersion={projectsVersion}
            onFund={handleFundV2Project}
            onTransactionConfirmed={refreshV2WalletBalances}
          />
        </div>

        <ProjectAssistant />

        <div id="create-project" className="scroll-mt-24">
          <MilestoneBuilder
            key={`create-v2-${address}`}
            address={address}
            onCreate={handleCreateV2Project}
          />
        </div>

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

        <MyProjects
          key={`my-projects-${address}`}
          address={address}
          refreshVersion={projectsVersion}
        />

        <div className="max-w-7xl mx-auto px-6 pb-20">

          <TransactionHistory
            address={address}
            transactions={transactions}
            loading={historyLoading}
            error={historyError}
          />

        </div>

        <FeaturedProjects
          key={`legacy-projects-${address}`}
          address={address}
          refreshVersion={projectsVersion}
          onFund={handleFundProject}
          onClaim={handleClaimFunds}
          onRefund={handleRefund}
        />

      </main>

    </div>

  )

}

export default App
