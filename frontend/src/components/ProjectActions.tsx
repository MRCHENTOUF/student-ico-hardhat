import { useEffect, useState } from 'react'
import { BrowserProvider, parseUnits } from 'ethers'
import { Wallet, LoaderCircle, CheckCircle, ExternalLink } from 'lucide-react'
import { getContribution } from '../services/crowdfunding'
import type { StudentProject } from '../services/crowdfunding'

type ProjectActionsProps = {
  project: StudentProject
  address: string
  expired: boolean
  refreshVersion: number
  onClaim: (projectId: number) => Promise<string>
  onRefund: (projectId: number) => Promise<string>
}

function ProjectActions({
  project,
  address,
  expired,
  refreshVersion,
  onClaim,
  onRefund
}: ProjectActionsProps) {
  const [contribution, setContribution] = useState<string | null>(null)
  const [reading, setReading] = useState(true)
  const [readError, setReadError] = useState('')
  const [pending, setPending] = useState<'claim' | 'refund' | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState<{
    action: 'claim' | 'refund'
    hash: string
  } | null>(null)

  const projectId = project.id
  const isCreator = address.toLowerCase() === project.creator.toLowerCase()
  const goalReached = parseUnits(project.raised, 18) >= parseUnits(project.goal, 18)

  // Read the connected wallet's contribution from Sepolia.
  useEffect(() => {
    let cancelled = false

    async function loadContribution() {
      setContribution(null)
      setReadError('')
      setReading(true)

      try {
        if (!address || !window.ethereum) return

        const provider = new BrowserProvider(window.ethereum)
        const amount = await getContribution(provider, projectId, address)

        if (!cancelled) setContribution(amount)
      } catch (err) {
        if (!cancelled) {
          setReadError(err instanceof Error ? err.message : 'Unable to load contribution.')
        }
      } finally {
        if (!cancelled) setReading(false)
      }
    }

    void loadContribution()
    return () => { cancelled = true }
  }, [address, projectId, refreshVersion])

  const canClaim = Boolean(address) && expired && goalReached && isCreator && !project.claimed
  const canRefund = Boolean(address) && expired && !goalReached && !reading &&
    contribution !== null && parseUnits(contribution, 18) > 0n

  async function handleAction(action: 'claim' | 'refund') {
    if (pending || (action === 'claim' ? !canClaim : !canRefund)) return

    setPending(action)
    setError('')
    setSuccess(null)

    try {
      const hash = action === 'claim'
        ? await onClaim(projectId)
        : await onRefund(projectId)

      setSuccess({ action, hash })
      if (action === 'refund') setContribution('0.0')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaction failed.')
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="mt-6 border-t border-slate-100 pt-5 space-y-3">
      <div className="bg-slate-50 rounded-xl p-4">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <Wallet size={16} /> Your Contribution
        </div>
        <p className="mt-2 font-bold text-slate-900">
          {!address ? 'Connect wallet' : reading ? 'Loading...' : contribution === null ? 'Unavailable' : `${contribution} STC`}
        </p>
        {readError && <p role="alert" className="mt-2 text-xs text-red-600 break-words">{readError}</p>}
      </div>

      {project.claimed ? (
        <p className="text-sm font-semibold text-green-700">Funds claimed by creator.</p>
      ) : !expired ? (
        <p className="text-sm text-slate-500">Claim and refund become available after the deadline, according to the funding result.</p>
      ) : goalReached ? (
        isCreator ? (
          <button type="button" disabled={!canClaim || pending !== null || success?.action === 'claim'}
            onClick={() => void handleAction('claim')}
            className="w-full bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
            {pending === 'claim' && <LoaderCircle size={18} className="animate-spin" />}
            {pending === 'claim' ? 'Claiming...' : `Claim ${project.raised} STC`}
          </button>
        ) : (
          <p className="text-sm text-green-700">Funding successful. Only the creator can claim the funds.</p>
        )
      ) : canRefund ? (
        <button type="button" disabled={pending !== null || success?.action === 'refund'}
          onClick={() => void handleAction('refund')}
          className="w-full bg-amber-500 hover:bg-amber-600 text-white py-3 rounded-xl font-semibold flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed">
          {pending === 'refund' && <LoaderCircle size={18} className="animate-spin" />}
          {pending === 'refund' ? 'Refunding...' : `Refund ${contribution} STC`}
        </button>
      ) : (
        <p className="text-sm text-slate-500">
          {reading ? 'Checking refund eligibility...' : contribution === null ? 'Refund eligibility unavailable.' : 'No contribution to refund.'}
        </p>
      )}

      {success && (
        <div role="status" className="bg-green-50 text-green-700 rounded-xl p-4">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle size={18} />
            {success.action === 'claim' ? 'Funds Claimed Successfully!' : 'Refund Successful!'}
          </p>
          <a href={`https://sepolia.etherscan.io/tx/${success.hash}`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-2 text-sm mt-3">
            View on Etherscan <ExternalLink size={14} />
          </a>
        </div>
      )}
      {error && <div role="alert" className="bg-red-50 text-red-600 text-sm rounded-xl p-3 break-words">{error}</div>}
    </div>
  )
}

export default ProjectActions
