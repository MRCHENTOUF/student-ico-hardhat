import { useRef, useState } from 'react'
import { formatSTC } from '../services/crowdfundingV2'
import type { VotingSession } from '../services/crowdfundingV2'

type Props = {
  session: VotingSession
  chainTime: bigint
  contribution: bigint
  hasVoted: boolean
  isCreator: boolean
  submitted: boolean
  cancelled: boolean
  preview?: boolean
  onVote?: (support: boolean) => Promise<string>
  onFinalize?: () => Promise<string>
}

function percent(weight: bigint, total: bigint) {
  if (total <= 0n) return '0%'
  const bps = weight * 10000n / total
  return `${bps / 100n}${bps % 100n ? `.${(bps % 100n).toString().padStart(2, '0')}` : ''}%`
}
function barWidth(weight: bigint, total: bigint) {
  if (total <= 0n) return '0%'
  const bps = weight * 10000n / total
  return `${Number(bps > 10000n ? 10000n : bps) / 100}%`
}

export default function MilestoneVoting({ session, chainTime, contribution, hasVoted, isCreator, submitted, cancelled, preview = false, onVote, onFinalize }: Props) {
  const [choice, setChoice] = useState<boolean | null>(null)
  const [pending, setPending] = useState<'vote' | 'finalize' | null>(null)
  const [error, setError] = useState('')
  const busy = useRef(false)
  const participation = session.yesWeight + session.noWeight
  const quorumRequired = (session.eligibleWeight + 1n) / 2n
  const quorumMet = session.eligibleWeight > 0n && participation >= quorumRequired
  const majority = session.yesWeight > session.noWeight
  const active = submitted && !cancelled && !session.finalized && session.endsAt > 0n && chainTime >= session.startsAt && chainTime < session.endsAt
  const ended = submitted && !cancelled && !session.finalized && session.endsAt > 0n && chainTime >= session.endsAt
  const canVote = !preview && active && !isCreator && contribution > 0n && !hasVoted && !!onVote
  const canFinalize = !preview && ended && !!onFinalize
  const label = session.finalized ? 'Finalized' : cancelled ? 'Cancelled' : ended ? 'Awaiting finalization' : active ? 'Voting open' : 'Voting closed'

  async function act(action: 'vote' | 'finalize') {
    if (busy.current || (action === 'vote' ? !canVote || choice === null : !canFinalize)) return
    busy.current = true; setPending(action); setError('')
    try {
      if (action === 'vote' && choice !== null && onVote) await onVote(choice)
      else if (action === 'finalize' && onFinalize) await onFinalize()
      setChoice(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaction failed.')
    } finally { busy.current = false; setPending(null) }
  }

  return <section className="mt-4 border-t border-slate-100 pt-3 space-y-3">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <h5 className="font-semibold text-sm text-slate-900">Contributor voting</h5>
      <span className="rounded-full bg-blue-50 text-blue-700 text-xs px-2 py-1">{preview ? 'Demo · voting open' : label}</span>
    </div>
    {preview && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Separate voting example for a successfully funded project. Sample figures only; no transactions.</p>}
    {!preview && session.endsAt > 0n && <p className="text-xs text-slate-500">Voting deadline: {new Date(Number(session.endsAt) * 1000).toLocaleString('en-GB')}</p>}
    <div className="rounded-xl bg-slate-50 p-3 space-y-3">
      {([['YES', session.yesWeight, 'bg-emerald-500', 'text-emerald-700'], ['NO', session.noWeight, 'bg-red-500', 'text-red-700']] as const).map(([name, weight, color, ink]) => <div key={name}>
        <div className="flex flex-wrap justify-between gap-1 text-xs"><span className={`font-semibold ${ink}`}>{name}</span><span className="break-all">{formatSTC(weight)} STC · {percent(weight, participation)}</span></div>
        <div className="mt-1 h-2 rounded-full bg-slate-200 overflow-hidden"><div className={`h-full rounded-full ${color}`} style={{ width: barWidth(weight, participation) }} /></div>
      </div>)}
      <p className="text-xs text-slate-500">YES/NO percentages are based on votes cast.</p>
      <div className="border-t border-slate-200 pt-3">
        <div className="flex justify-between flex-wrap gap-1 text-xs font-medium"><span>Participation</span><span>{percent(participation, session.eligibleWeight)}</span></div>
        <div className="mt-2 h-2 bg-slate-200 rounded-full overflow-hidden relative"><div className="h-full bg-blue-500 rounded-full" style={{ width: barWidth(participation, session.eligibleWeight) }} /><div className="absolute left-1/2 top-0 h-full border-l-2 border-slate-600" /></div>
        <p className="mt-2 text-xs text-slate-600 break-all">{formatSTC(participation)} / {formatSTC(session.eligibleWeight)} STC eligible</p>
        <p className={`mt-1 text-xs font-medium ${quorumMet ? 'text-emerald-700' : 'text-amber-700'}`}>{quorumMet ? 'Quorum reached' : 'Quorum not reached'} · minimum 50%</p>
        <p className="mt-1 text-xs text-slate-600">{session.finalized ? 'Final vote tally' : 'Current tally'}: {quorumMet && majority ? 'meets approval rules' : 'does not meet approval rules'}. {session.finalized ? '' : 'Not a final result.'}</p>
      </div>
    </div>
    <p className="text-xs text-slate-600 break-all">{preview ? 'Example voting weight' : 'Your eligible voting weight'}: <strong>{formatSTC(isCreator ? 0n : contribution)} STC</strong></p>
    {!preview && hasVoted && <p className="rounded-lg bg-green-50 p-2 text-xs text-green-700">Your vote is recorded. Only one vote per milestone is allowed.</p>}
    {!preview && active && !hasVoted && isCreator && <p className="text-xs text-slate-500">Project creators cannot vote.</p>}
    {!preview && active && !hasVoted && !isCreator && contribution === 0n && <p className="text-xs text-slate-500">Only contributors can vote.</p>}
    {(preview || canVote) && <>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={choice === true} disabled={!canVote || pending !== null} onClick={() => setChoice(true)} className={`rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50 ${choice === true ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>Vote YES</button>
        <button type="button" aria-pressed={choice === false} disabled={!canVote || pending !== null} onClick={() => setChoice(false)} className={`rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50 ${choice === false ? 'bg-red-600 text-white border-red-600' : 'bg-red-50 text-red-700 border-red-200'}`}>Vote NO</button>
      </div>
      <p className="text-xs text-slate-500">Votes are public on-chain and cannot be changed.</p>
      <button type="button" disabled={!canVote || choice === null || pending !== null} onClick={() => void act('vote')} className="w-full rounded-lg bg-blue-600 text-white py-2.5 text-sm font-semibold disabled:opacity-50">{preview ? 'Voting unavailable in preview' : pending === 'vote' ? 'Confirming vote…' : choice === null ? 'Choose YES or NO' : `Confirm ${choice ? 'YES' : 'NO'} vote`}</button>
    </>}
    {(preview || ended) && <>
      <button type="button" disabled={!canFinalize || pending !== null} onClick={() => void act('finalize')} className="w-full rounded-lg border border-blue-200 bg-blue-50 text-blue-700 py-2.5 text-sm font-semibold disabled:opacity-50">{pending === 'finalize' ? 'Confirming result…' : 'Finalize vote'}</button>
      <p className="text-xs text-slate-500">Anyone may finalize after the deadline. Approval requires quorum and YES &gt; NO. Finalization does not release STC; rejection cancels the project.</p>
    </>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700 break-words">{error}</p>}
  </section>
}
