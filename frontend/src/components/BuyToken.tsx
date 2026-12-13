import { useState } from 'react'
import { formatEther, parseEther, parseUnits } from 'ethers'

import {
  Coins,
  Wallet,
  ArrowDown,
  Info,
  LoaderCircle,
  CheckCircle,
  AlertCircle,
  ExternalLink
} from 'lucide-react'

type BuyTokenProps = {
  address: string
  tokenPrice: string | null
  availableTokens: string | null
  onBuy: (amount: number) => Promise<string>
}

function BuyToken({
  address,
  tokenPrice,
  availableTokens,
  onBuy
}: BuyTokenProps) {

  const [amount, setAmount] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [txHash, setTxHash] = useState('')

  const validAmount =
    Number.isSafeInteger(amount) && amount > 0

  const totalCost =
    tokenPrice !== null && validAmount
      ? formatEther(parseEther(tokenPrice) * BigInt(amount))
      : '0'

  const enoughTokens =
    availableTokens !== null &&
    validAmount &&
    parseUnits(availableTokens, 18) >= BigInt(amount) * 10n ** 18n

  const canBuy =
    Boolean(address) &&
    tokenPrice !== null &&
    validAmount &&
    enoughTokens &&
    !loading

  async function handlePurchase() {

    if (!canBuy) return

    setLoading(true)
    setError('')
    setTxHash('')

    try {

      const hash = await onBuy(amount)

      setTxHash(hash)

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : 'Transaction failed.'
      )

    } finally {

      setLoading(false)

    }
  }

  return (
    <section id="ico" className="bg-slate-50 py-20">

      <div className="max-w-7xl mx-auto px-6">

        <div className="text-center mb-12">

          <p className="text-blue-600 font-semibold">
            STUDENTCOIN ICO
          </p>

          <h2 className="text-4xl font-bold text-slate-900 mt-3">
            Get Your First STC
          </h2>

          <p className="text-slate-500 mt-4">
            Discover the utility token behind StudentLaunch.
          </p>

        </div>

        <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-3xl shadow-lg p-8">

          <div className="flex items-center gap-3 mb-8">

            <div className="bg-blue-100 text-blue-600 p-3 rounded-xl">
              <Coins size={28} />
            </div>

            <div>

              <h3 className="text-xl font-bold text-slate-900">
                Buy StudentCoin
              </h3>

              <p className="text-sm text-slate-500">
                1 STC = {tokenPrice ?? '—'} Sepolia ETH
              </p>

            </div>

          </div>

          {/* Token Amount */}

          <div className="bg-slate-50 p-5 rounded-2xl">

            <label
              htmlFor="token-amount"
              className="text-sm text-slate-500"
            >
              You receive
            </label>

            <div className="flex items-center justify-between mt-3">

              <input
                id="token-amount"
                type="number"
                min="1"
                max={availableTokens ?? undefined}
                step="1"
                value={amount || ''}
                disabled={loading}
                onChange={(e) => {
                  setAmount(Number(e.target.value))
                  setError('')
                  setTxHash('')
                }}
                className="w-full text-3xl font-bold outline-none bg-transparent"
              />

              <span className="font-bold text-blue-600">
                STC
              </span>

            </div>

            <p className="text-xs text-slate-500 mt-3">
              Available: {availableTokens ?? '—'} STC
            </p>

            {!validAmount && (
              <p className="text-sm text-red-600 mt-2">
                Enter a positive whole number.
              </p>
            )}

            {validAmount && availableTokens !== null && !enoughTokens && (
              <p className="text-sm text-red-600 mt-2">
                Not enough STC available.
              </p>
            )}

          </div>

          <div className="flex justify-center py-4">
            <ArrowDown className="text-slate-400" />
          </div>

          {/* ETH Cost */}

          <div className="bg-slate-50 p-5 rounded-2xl">

            <p className="text-sm text-slate-500">
              You pay
            </p>

            <div className="flex justify-between items-center mt-3">

              <span className="text-3xl font-bold break-all">
                {tokenPrice === null ? '—' : totalCost}
              </span>

              <span className="font-bold text-slate-700">
                ETH
              </span>

            </div>

          </div>

          {/* Purchase Button */}

          <button
            onClick={handlePurchase}
            disabled={!canBuy}
            className="mt-6 w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-xl font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >

            {loading ? (

              <>
                <LoaderCircle
                  size={20}
                  className="animate-spin"
                />

                Processing Transaction...
              </>

            ) : (

              <>
                <Wallet size={20} />

                {!address
                  ? 'Connect Wallet First'
                  : tokenPrice === null
                    ? 'Token Price Unavailable'
                    : `Buy ${amount || 0} STC`}
              </>

            )}

          </button>

          {/* Transaction Success */}

          {txHash && (

            <div
              role="status"
              className="mt-5 bg-green-50 border border-green-200 rounded-xl p-4"
            >

              <div className="flex items-center gap-2 text-green-700 font-semibold">

                <CheckCircle size={20} />

                Transaction Successful!

              </div>

              <p className="text-sm text-green-600 mt-2">
                Your STC purchase has been confirmed.
              </p>

              <a
                href={`https://sepolia.etherscan.io/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm font-semibold text-green-700 mt-3"
              >

                View on Etherscan

                <ExternalLink size={15} />

              </a>

            </div>

          )}

          {/* Transaction Error */}

          {error && (

            <div
              role="alert"
              className="mt-5 bg-red-50 border border-red-200 rounded-xl p-4"
            >

              <div className="flex items-center gap-2 text-red-700 font-semibold">

                <AlertCircle size={20} />

                Transaction Error

              </div>

              <p className="text-sm text-red-600 mt-2 break-words">
                {error}
              </p>

            </div>

          )}

          <div className="flex items-start gap-2 mt-5 text-sm text-slate-500">

            <Info size={18} className="shrink-0" />

            <p>
              Sepolia testnet only. STC is an educational
              token. Estimated cost excludes gas fees.
            </p>

          </div>

        </div>

      </div>

    </section>
  )
}

export default BuyToken