import { useEffect, useState } from 'react'
import { BrowserProvider } from 'ethers'
import { formatSTC, getV2ProjectDetails, submitV2Milestone, castV2Vote, finalizeV2Vote, releaseV2Milestone, cancelV2ExpiredMilestone, refundV2Project } from '../services/crowdfundingV2'
import type { V2Milestone, V2Project, V2ProjectDetails } from '../services/crowdfundingV2'
import EvidenceSubmission from './EvidenceSubmission'
import MilestoneVoting from './MilestoneVoting'
import EscrowActions, { getEscrowActions } from './EscrowActions'
import type { EscrowAction } from './EscrowActions'

type Props = {
  project: V2Project
  address: string
  refreshVersion: string
  preview?: boolean
  onProjectChanged?: () => void
}

const demoMilestones: V2Milestone[] = [
  { title: 'Design & Research', shareBps: 2000n },
  { title: 'Prototype Development', shareBps: 3000n },
  { title: 'Testing & Validation', shareBps: 3000n },
  { title: 'Final Delivery', shareBps: 2000n },
].map((m, i) => ({ ...m, id: BigInt(i + 1), status: 'Pending' as const, proofURI: '',
  submittedAt: 0n, submissionDeadline: 0n, hasVoted: false,
  voting: { startsAt: 0n, endsAt: 0n, eligibleWeight: 0n, yesWeight: 0n, noWeight: 0n, finalized: false },
}))

const badge: Record<V2Milestone['status'], string> = {
  Pending: 'bg-slate-100 text-slate-600',
  Submitted: 'bg-blue-100 text-blue-700',
  Approved: 'bg-emerald-100 text-emerald-700',
  Rejected: 'bg-red-100 text-red-700',
  Released: 'bg-green-100 text-green-700',
}

function dateLabel(seconds: bigint) {
  return new Date(Number(seconds) * 1000).toLocaleString('en-GB')
}

// Only explicit HTTPS links are clickable; arbitrary on-chain strings are untrusted.
function safeProofLink(reference: string): string | null {
  try {
    const url = new URL(reference)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch { return null }
}

export default function MilestoneTimeline({ project, address, refreshVersion, preview = false, onProjectChanged }: Props) {
  const [open, setOpen] = useState(false)
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<{ key: string; data: V2ProjectDetails } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)
  const [submission, setSubmission] = useState<{ identity: string; milestoneId: bigint; hash: string } | null>(null)
  const [voteReceipt, setVoteReceipt] = useState<{ identity: string; milestoneId: bigint; action: string; hash: string } | null>(null)
  const [escrowReceipt, setEscrowReceipt] = useState<{ identity: string; action: EscrowAction; hash: string } | null>(null)
  const projectId = project.id
  const identity = `${projectId}:${address.toLowerCase()}`
  const key = `${projectId}:${address}:${refreshVersion}:${retry}`
  const details = result?.key === key ? result.data : null
  const error = failure?.key === key ? failure.message : ''

  useEffect(() => {
    if (!open || preview || !address) return
    let cancelled = false
    async function load() {
      try {
        if (!window.ethereum) throw new Error('Wallet provider not available.')
        const data = await getV2ProjectDetails(new BrowserProvider(window.ethereum), projectId, address)
        if (!cancelled) { setResult({ key, data }); setFailure(null) }
      } catch (err) {
        if (!cancelled) {
          setResult(null)
          setFailure({ key, message: err instanceof Error ? err.message : 'Unable to load milestones.' })
        }
      }
    }
    void load()
    return () => { cancelled = true }
  }, [open, preview, address, projectId, key])

  const milestones = preview ? demoMilestones : details?.milestones ?? []
  const snapshot = details?.project ?? project
  const fundingOpen = preview || (details !== null && details.chainTime < snapshot.deadline)
  const funded = !fundingOpen && snapshot.raised >= snapshot.goal
  const basis = funded ? snapshot.raised : snapshot.goal
  const released = milestones.filter(m => m.status === 'Released').length
  const isCreator = !!address && address.toLowerCase() === snapshot.creator.toLowerCase()
  const submissionReceipt = submission?.identity === identity ? submission : null

  async function submitEvidence(milestoneId: bigint, proof: string) {
    if (preview || !address || !window.ethereum) throw new Error('Connect your wallet on Sepolia first.')
    const provider = new BrowserProvider(window.ethereum)
    // Read a fresh snapshot before asking the wallet to submit a transaction.
    const fresh = await getV2ProjectDetails(provider, projectId, address)
    const index = fresh.milestones.findIndex(m => m.id === milestoneId)
    const milestone = fresh.milestones[index]
    if (!milestone || fresh.project.creator.toLowerCase() !== address.toLowerCase()
      || fresh.project.cancelled || fresh.chainTime < fresh.project.deadline
      || fresh.project.raised < fresh.project.goal || milestone.status !== 'Pending'
      || (index > 0 && fresh.milestones[index - 1].status !== 'Released')
      || milestone.submissionDeadline === 0n || fresh.chainTime >= milestone.submissionDeadline) {
      setRetry(v => v + 1)
      throw new Error('This milestone is no longer eligible for submission. Timeline refreshed.')
    }
    const hash = await submitV2Milestone(provider, address, projectId, milestoneId, proof)
    setSubmission({ identity, milestoneId, hash })
    setRetry(v => v + 1)
    onProjectChanged?.()
    return hash
  }
  async function voteAction(milestoneId: bigint, action: 'vote' | 'finalize', support = false) {
    if (preview || !address || !window.ethereum) throw new Error('Connect your wallet on Sepolia first.')
    const provider = new BrowserProvider(window.ethereum)
    const fresh = await getV2ProjectDetails(provider, projectId, address)
    const m = fresh.milestones.find(item => item.id === milestoneId)
    if (!m || fresh.project.cancelled || m.status !== 'Submitted' || m.voting.finalized || m.voting.endsAt === 0n) {
      throw new Error('Voting session is no longer eligible. Refresh the timeline.')
    }
    if (action === 'vote') {
      if (fresh.chainTime < m.voting.startsAt || fresh.chainTime >= m.voting.endsAt || m.hasVoted
        || fresh.contribution <= 0n || fresh.project.creator.toLowerCase() === address.toLowerCase()) {
        throw new Error('You cannot vote in this session. Refresh the timeline.')
      }
    } else if (fresh.chainTime < m.voting.endsAt) {
      throw new Error('Voting is still active.')
    }
    const hash = action === 'vote'
      ? await castV2Vote(provider, address, projectId, milestoneId, support)
      : await finalizeV2Vote(provider, address, projectId, milestoneId)
    setVoteReceipt({ identity, milestoneId, action: action === 'vote' ? `${support ? 'YES' : 'NO'} vote` : 'Vote finalization', hash })
    setRetry(v => v + 1)
    onProjectChanged?.()
    return hash
  }
  async function escrowAction(action: EscrowAction, milestoneId?: bigint) {
    if (preview || !address || !window.ethereum) throw new Error('Connect your wallet on Sepolia first.')
    const provider = new BrowserProvider(window.ethereum)
    const fresh = await getV2ProjectDetails(provider, projectId, address)
    const eligible = getEscrowActions(fresh)
    let hash: string
    if (action === 'release') {
      if (milestoneId === undefined || eligible.release?.id !== milestoneId) throw new Error('Milestone no longer eligible for release. Refresh the timeline.')
      hash = await releaseV2Milestone(provider, address, projectId, milestoneId)
    } else if (action === 'cancel') {
      if (milestoneId === undefined || eligible.cancel?.id !== milestoneId) throw new Error('Milestone no longer eligible for cancellation. Refresh the timeline.')
      hash = await cancelV2ExpiredMilestone(provider, address, projectId, milestoneId)
    } else {
      if (!eligible.canRefund) throw new Error('Refund no longer available. Refresh the timeline.')
      hash = await refundV2Project(provider, address, projectId)
    }
    setEscrowReceipt({ identity, action, hash })
    setRetry(v => v + 1)
    onProjectChanged?.()
    return hash
  }
  let cumulativeBps = 0n

  return (
    <section className="mt-5 border-t border-slate-100 pt-4">
      <button type="button" aria-expanded={open} onClick={() => { if (!open) setRetry(v => v + 1); setOpen(v => !v) }}
        className="w-full flex justify-between items-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700">
        <span>{open ? 'Hide milestones' : 'View milestone timeline'}</span><span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="mt-4 space-y-4">
        {!preview && submissionReceipt && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700 break-words">Milestone {submissionReceipt.milestoneId.toString()} evidence confirmed. <a href={`https://sepolia.etherscan.io/tx/${submissionReceipt.hash}`} target="_blank" rel="noopener noreferrer" className="underline font-medium">View transaction</a></p>}
        {!preview && voteReceipt?.identity === identity && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700 break-words">Milestone {voteReceipt.milestoneId.toString()} · {voteReceipt.action} confirmed. <a href={`https://sepolia.etherscan.io/tx/${voteReceipt.hash}`} target="_blank" rel="noopener noreferrer" className="underline">View transaction</a></p>}
        {!preview && escrowReceipt?.identity === identity && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-700 break-words">{escrowReceipt.action === 'release' ? 'Milestone payment' : escrowReceipt.action === 'cancel' ? 'Project cancellation' : 'Refund'} confirmed. <a href={`https://sepolia.etherscan.io/tx/${escrowReceipt.hash}`} target="_blank" rel="noopener noreferrer" className="underline">View transaction</a></p>}
        {!preview && address && <button type="button" className="text-xs text-blue-700 underline" onClick={() => setRetry(v => v + 1)}>Refresh timeline</button>}
        {!preview && !address ? <p className="text-sm text-slate-500">Connect your wallet to view milestones.</p> :
         !preview && error ? <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700 break-words">{error}<button type="button" onClick={() => setRetry(v => v + 1)} className="block mt-2 underline font-semibold">Retry</button></div> :
         !preview && !details ? <p role="status" className="text-sm text-blue-700">Loading milestone timeline…</p> : <>
          <div className="flex justify-between gap-2 text-sm font-semibold"><span>Milestone progress</span><span>{released}/{milestones.length} released</span></div>
          <div className="h-2 bg-slate-100 rounded-full overflow-hidden" role="progressbar" aria-label="Milestones released" aria-valuemin={0} aria-valuemax={100} aria-valuenow={milestones.length ? Math.floor(released * 100 / milestones.length) : 0}>
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${milestones.length ? released * 100 / milestones.length : 0}%` }} />
          </div>
          {preview && <p className="text-xs text-amber-700">Example milestone plan only. No blockchain transactions.</p>}
          {snapshot.cancelled && !preview && <p className="text-xs text-red-700">Project cancelled. Unreleased milestones will not be paid.</p>}
          {!fundingOpen && !funded && <p className="text-xs text-red-700">Funding goal missed. Milestone payouts are unavailable.</p>}
          <p className="text-xs text-slate-500">{funded ? 'Allocation based on total funding collected.' : 'Estimated allocation at the funding goal.'}</p>
          <ol className="space-y-3 border-l-2 border-slate-200 ml-2 pl-4">
            {milestones.map((m, index) => {
              const previous = cumulativeBps
              cumulativeBps += m.shareBps
              const allocation = basis * cumulativeBps / 10000n - basis * previous / 10000n
              const expired = !!details && m.status === 'Pending' && m.submissionDeadline > 0n && details.chainTime >= m.submissionDeadline && funded && !snapshot.cancelled
              const canSubmit = !preview && !!details && isCreator && funded && !snapshot.cancelled
                && m.status === 'Pending' && (index === 0 || milestones[index - 1].status === 'Released')
                && m.submissionDeadline > 0n && details.chainTime < m.submissionDeadline
              const proofLink = safeProofLink(m.proofURI)
              return <li key={m.id.toString()} className="relative rounded-xl border border-slate-200 p-3">
                <span aria-hidden="true" className={`absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-white ${m.status === 'Released' ? 'bg-emerald-500' : m.status === 'Rejected' ? 'bg-red-500' : 'bg-blue-400'}`} />
                <div className="flex items-start justify-between gap-2 flex-wrap"><span className="text-xs font-medium text-blue-700">Milestone {m.id.toString()}</span><span className={`text-xs rounded-full px-2 py-1 font-medium ${badge[m.status]}`}>{m.status}</span></div>
                <h4 className="mt-2 font-semibold text-sm text-slate-900 break-words">{m.title}</h4>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600"><span>{`${m.shareBps / 100n}${m.shareBps % 100n ? `.${(m.shareBps % 100n).toString().padStart(2, '0')}` : ''}`}%</span><span className="font-semibold break-all">{formatSTC(allocation)} STC</span></div>
                {!preview && m.status === 'Pending' && !snapshot.cancelled && (funded || fundingOpen) && <p className={`mt-2 text-xs ${expired ? 'text-red-700' : 'text-slate-500'}`}>{expired ? 'Submission deadline expired · ' : ''}{m.submissionDeadline > 0n ? `Proof due: ${dateLabel(m.submissionDeadline)}` : 'Proof window opens after previous release.'}</p>}
                {!preview && m.submittedAt > 0n && <p className="mt-2 text-xs text-slate-500">Proof submitted: {dateLabel(m.submittedAt)}</p>}
                {!preview && m.status === 'Submitted' && m.voting.endsAt > 0n && <p className="mt-2 text-xs text-blue-700">{details && details.chainTime >= m.voting.endsAt ? 'Voting ended · Awaiting finalization' : `Voting ends: ${dateLabel(m.voting.endsAt)}`}</p>}
                {!preview && m.proofURI && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs space-y-1">
                  <p className="font-semibold text-slate-700">Submitted evidence</p>
                  <p className="break-all text-slate-600">{m.proofURI}</p>
                  {proofLink && <a href={proofLink} target="_blank" rel="noopener noreferrer" className="inline-block text-blue-700 underline">Open external evidence ↗</a>}
                  <p className="text-slate-500">Creator-provided reference; content is not verified by StudentLaunch.</p>
                </div>}
                {preview && index === 0 && <EvidenceSubmission preview />}
                {canSubmit && <EvidenceSubmission key={`${identity}:${m.id}`} onSubmit={proof => submitEvidence(m.id, proof)} />}

                {!preview && details && m.voting.endsAt > 0n && <MilestoneVoting key={`${identity}:${m.id}`} session={m.voting} chainTime={details.chainTime} contribution={details.contribution} hasVoted={m.hasVoted} isCreator={isCreator} submitted={m.status === 'Submitted'} cancelled={snapshot.cancelled} onVote={support => voteAction(m.id, 'vote', support)} onFinalize={() => voteAction(m.id, 'finalize')} />}
              </li>
            })}
          </ol>
          {preview && <div className="rounded-xl border border-blue-100 p-3"><MilestoneVoting preview session={{ startsAt: 1n, endsAt: 259201n, eligibleWeight: 1000n * 10n ** 18n, yesWeight: 600n * 10n ** 18n, noWeight: 200n * 10n ** 18n, finalized: false }} chainTime={2n} contribution={100n * 10n ** 18n} hasVoted={false} isCreator={false} submitted cancelled={false} /></div>}
          {preview ? <EscrowActions preview /> : details && <EscrowActions key={identity} details={details} onAction={escrowAction} />}
          {details && <p className="text-xs text-slate-500">Blockchain snapshot: {dateLabel(details.chainTime)}</p>}
        </>}
      </div>}
    </section>
  )
}
