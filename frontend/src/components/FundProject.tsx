import { useState } from 'react'
import {
  Coins,
  LoaderCircle,
  CheckCircle,
  ExternalLink
} from 'lucide-react'

type FundProjectProps = {
  projectId: number
  expired: boolean
  onFund: (projectId: number, amount: string) => Promise<string>
}

function FundProject({
  projectId,
  expired,
  onFund
}: FundProjectProps) {

  const [amount, setAmount] = useState('1')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [txHash, setTxHash] = useState('')

  async function handleFund() {

    if (loading || expired) return

    setLoading(true)
    setError('')
    setTxHash('')

    try {

      const hash = await onFund(projectId, amount)

      setTxHash(hash)

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : 'Funding failed.'
      )

    } finally {

      setLoading(false)

    }
  }

  return (
    <div className="mt-6 border-t border-slate-100 pt-5">

      <label className="text-sm font-medium text-slate-600">
        Contribution Amount
      </label>

      <div className="flex items-center bg-slate-50 rounded-xl p-3 mt-2">

        <input
          type="number"
          min="0"
          step="any"
          value={amount}
          disabled={loading || expired}
          onChange={e => setAmount(e.target.value)}
          className="w-full bg-transparent outline-none font-bold"
          aria-label="Contribution amount in STC"
        />

        <span className="text-blue-600 font-bold">
          STC
        </span>

      </div>

      <button
        onClick={handleFund}
        disabled={
          loading ||
          expired ||
          !Number.isFinite(Number(amount)) ||
          Number(amount) <= 0
        }
        className="mt-4 w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
      >

        {loading ? (

          <>
            <LoaderCircle
              size={18}
              className="animate-spin"
            />
            Processing...
          </>

        ) : (

          <>
            <Coins size={18} />

            {expired
              ? 'Funding Closed'
              : `Fund ${amount} STC`}

          </>

        )}

      </button>

      <p className="text-xs text-slate-500 mt-3">
        Funding may require two confirmations:
        token approval and contribution.
      </p>

      {txHash && (

        <div
          role="status"
          className="mt-4 bg-green-50 rounded-xl p-4 text-green-700"
        >

          <div className="flex items-center gap-2 font-semibold">

            <CheckCircle size={18} />

            Funding Successful!

          </div>

          <a
            href={`https://sepolia.etherscan.io/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm mt-3"
          >

            View on Etherscan

            <ExternalLink size={14} />

          </a>

        </div>

      )}

      {error && (

        <div
          role="alert"
          className="mt-4 bg-red-50 text-red-600 text-sm rounded-xl p-3 break-words"
        >
          {error}
        </div>

      )}

    </div>
  )
}

export default FundProject