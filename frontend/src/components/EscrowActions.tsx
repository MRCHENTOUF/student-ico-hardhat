import { useRef, useState } from 'react'
import { formatSTC } from '../services/crowdfundingV2'
import type { V2ProjectDetails } from '../services/crowdfundingV2'

export type EscrowAction = 'release' | 'cancel' | 'refund'

// Shared by the display and the fresh on-chain preflight in MilestoneTimeline.
export function getEscrowActions(details: V2ProjectDetails) {
  const { project, milestones, chainTime } = details
  const funded = chainTime >= project.deadline && project.raised >= project.goal
  const next = milestones.find(m => m.status !== 'Released')
  const active = funded && !project.cancelled && project.refunded === 0n
  const release = active && next?.status === 'Approved' ? next : undefined
  const cancel = active && next?.status === 'Pending' && next.submissionDeadline > 0n
    && chainTime >= next.submissionDeadline ? next : undefined
  const cumulativeBps = release ? milestones.filter(m => m.id <= release.id)
    .reduce((sum, m) => sum + m.shareBps, 0n) : 0n
  const releaseAmount = release ? project.raised * cumulativeBps / 10000n - project.released : 0n
  return { release, cancel, releaseAmount, canRefund: details.canRefund }
}

type Props = {
  details?: V2ProjectDetails
  preview?: boolean
  onAction?: (action: EscrowAction, milestoneId?: bigint) => Promise<string>
}

const button = 'w-full rounded-xl px-3 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed'

export default function EscrowActions({ details, preview = false, onAction }: Props) {
  const [pending, setPending] = useState<EscrowAction | null>(null)
  const [error, setError] = useState('')
  const busy = useRef(false)

  async function execute(action: EscrowAction, milestoneId?: bigint) {
    if (preview || !onAction || busy.current) return
    const message = action === 'release'
      ? 'Release the approved milestone payment to the project creator?'
      : action === 'cancel'
        ? 'Cancel this project because the proof deadline expired? This cannot be undone.'
        : 'Request your available refund? Your recorded contribution will be settled.'
    if (!window.confirm(message)) return
    busy.current = true; setPending(action); setError('')
    try { await onAction(action, milestoneId) }
    catch (err) { setError(err instanceof Error ? err.message : 'Transaction failed.') }
    finally { busy.current = false; setPending(null) }
  }

  if (preview) return <section className="rounded-xl border border-blue-100 p-3 space-y-3">
    <h4 className="font-semibold text-sm text-slate-900">Escrow &amp; refunds</h4>
    <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Separate examples for a funded project. Sample data only; no transactions.</p>
    <div className="rounded-lg bg-slate-50 p-3 space-y-2 text-xs">
      <p className="font-semibold text-slate-800">Example A · Approved milestone</p>
      <p className="flex justify-between gap-2"><span>In escrow</span><strong>1,000 STC</strong></p>
      <p className="flex justify-between gap-2"><span>Available to release</span><strong>200 STC</strong></p>
      <button type="button" disabled className={`${button} bg-emerald-600 text-white`}>Release milestone · Preview</button>
    </div>
    <div className="rounded-lg bg-slate-50 p-3 space-y-2 text-xs">
      <p className="font-semibold text-slate-800">Example B · Cancelled project</p>
      <p className="flex justify-between gap-2"><span>Released to creator</span><strong>200 STC</strong></p>
      <p className="flex justify-between gap-2"><span>Refund pool</span><strong>800 STC</strong></p>
      <p className="flex justify-between gap-2"><span>Your contribution</span><strong>100 STC</strong></p>
      <p className="flex justify-between gap-2 text-emerald-700"><span>Available refund</span><strong>80 STC</strong></p>
      <button type="button" disabled className={`${button} bg-blue-600 text-white`}>Request refund · Preview</button>
    </div>
    <div className="rounded-lg bg-slate-50 p-3 space-y-2 text-xs">
      <p className="font-semibold text-slate-800">Example C · Proof deadline expired</p>
      <p>Cancellation opens proportional refunds for the remaining funds.</p>
      <button type="button" disabled className={`${button} border border-red-200 text-red-700`}>Cancel expired milestone · Preview</button>
    </div>
  </section>
  if (!details) return null
  const { project, contribution, refundable } = details
  const actions = getEscrowActions(details)
  return <section className="rounded-xl border border-blue-100 p-3 space-y-3">
    <h4 className="font-semibold text-sm text-slate-900">Escrow &amp; refunds</h4>
    <dl className="rounded-lg bg-slate-50 p-3 space-y-2 text-xs">
      {([['Total raised (historical)', project.raised], ['In escrow', project.remaining], ['Released to creator', project.released], ['Already refunded', project.refunded], ['Your recorded contribution', contribution], ['Available to release', actions.releaseAmount], ['Your available refund', refundable]] as const).map(([label, amount]) => <div key={label} className="flex justify-between gap-2"><dt className="text-slate-600">{label}</dt><dd className="font-semibold text-right break-all">{formatSTC(amount)} STC</dd></div>)}
    </dl>
    {actions.release && <div className="space-y-2"><p className="text-xs text-slate-600">Milestone {actions.release.id.toString()} approved. Anyone may trigger payment; tokens go only to the creator.</p><button type="button" disabled={!!pending || !onAction} onClick={() => void execute('release', actions.release?.id)} className={`${button} bg-emerald-600 text-white`}>{pending === 'release' ? 'Confirming…' : `Release ${formatSTC(actions.releaseAmount)} STC`}</button></div>}
    {actions.cancel && <div className="space-y-2"><p className="text-xs text-red-700">Milestone {actions.cancel.id.toString()} proof deadline expired. Cancellation is irreversible.</p><button type="button" disabled={!!pending || !onAction} onClick={() => void execute('cancel', actions.cancel?.id)} className={`${button} border border-red-200 text-red-700`}>{pending === 'cancel' ? 'Confirming…' : 'Cancel expired milestone'}</button></div>}
    {actions.canRefund && <div className="space-y-2"><p className="text-xs text-slate-600">{project.cancelled ? 'Refund of your proportional share of unreleased funds. The exact amount may differ by one base unit due to claim order.' : 'Funding failed. Your recorded contribution can be refunded in full.'}</p>{refundable === 0n && <p className="text-xs text-amber-700">This claim currently rounds to zero STC. Settling it still costs testnet gas.</p>}<button type="button" disabled={!!pending || !onAction} onClick={() => void execute('refund')} className={`${button} bg-blue-600 text-white`}>{pending === 'refund' ? 'Confirming…' : 'Request refund'}</button></div>}
    {!actions.release && !actions.cancel && !actions.canRefund && <p className="text-xs text-slate-500">No escrow action currently available for this account and project.</p>}
    {error && <p role="alert" className="text-xs text-red-700 break-words">{error}</p>}
  </section>
}
