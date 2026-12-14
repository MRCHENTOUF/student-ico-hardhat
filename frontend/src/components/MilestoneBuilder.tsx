import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { parseUnits } from 'ethers'
import { isV2Configured, validateMilestonePlan, formatSTC } from '../services/crowdfundingV2'
import type { MilestoneInput } from '../services/crowdfundingV2'

type Props = {
  address: string
  onCreate: (title: string, description: string, goal: string, durationDays: number, plan: MilestoneInput[]) => Promise<string>
}
type Row = { id: number; title: string; percent: string }
const field = 'w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60'

function percentageToBps(value: string): number | null {
  const clean = value.trim()
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null
  const [whole, fraction = ''] = clean.split('.')
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return bps > 0 && bps <= 10000 ? bps : null
}

export default function MilestoneBuilder({ address, onCreate }: Props) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [goal, setGoal] = useState('1000')
  const [days, setDays] = useState('7')
  const [rows, setRows] = useState<Row[]>([
    { id: 1, title: '', percent: '20' },
    { id: 2, title: '', percent: '30' },
    { id: 3, title: '', percent: '30' },
    { id: 4, title: '', percent: '20' },
  ])
  const nextId = useRef(5)
  const busyRef = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [hash, setHash] = useState('')
  const configured = isV2Configured()
  const shares = rows.map(row => percentageToBps(row.percent))
  const total = shares.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  const validShares = shares.every(value => value !== null) && total === 10000
  let goalUnits = 0n
  try { goalUnits = parseUnits(goal.trim(), 18) } catch { /* invalid input */ }
  const duration = Number(days)
  const valid = !!title.trim() && !!description.trim() && goalUnits > 0n && Number.isSafeInteger(duration) && duration >= 1 && duration <= 365 && validShares && rows.every(row => !!row.title.trim())

  function update(id: number, change: Partial<Pick<Row, 'title' | 'percent'>>) {
    setRows(previous => previous.map(row => row.id === id ? { ...row, ...change } : row))
    setHash(''); setError('')
  }
  function addRow() {
    if (rows.length >= 20 || pending) return
    const id = nextId.current++
    setRows(previous => [...previous, { id, title: '', percent: '' }])
    setHash(''); setError('')
  }
  function removeRow(id: number) {
    if (rows.length <= 1 || pending) return
    setRows(previous => previous.filter(row => row.id !== id))
    setHash(''); setError('')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || !address || !configured || busyRef.current) return
    busyRef.current = true
    setPending(true); setError(''); setHash('')
    try {
      const plan = rows.map((row, index) => ({ title: row.title.trim(), shareBps: shares[index]! }))
      validateMilestonePlan(plan)
      setHash(await onCreate(title.trim(), description.trim(), goal.trim(), duration, plan))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Project creation failed.')
    } finally {
      busyRef.current = false
      setPending(false)
    }
  }

  return (
    <section id="create-project-v2" className="bg-slate-50 py-16">
      <div className="max-w-5xl mx-auto px-6">
        <p className="text-blue-600 font-semibold mb-2">SMART MILESTONE ESCROW</p>
        <h2 className="text-3xl md:text-4xl font-bold text-slate-900">Create a Milestone Project</h2>
        <p className="text-slate-500 mt-3">Plan your project and release funding only after contributor approval.</p>
        {!configured && <p className="mt-5 rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">Preview mode — V2 is not deployed yet. You can design a plan, but no blockchain transaction will be sent.</p>}
        <form onSubmit={submit} className="mt-6 bg-white border border-slate-200 rounded-3xl p-5 md:p-8 shadow-sm space-y-6">
          <fieldset disabled={pending} className="space-y-5 min-w-0">
            <label className="block font-medium text-slate-700">Project title<input className={field + ' mt-2'} value={title} onChange={e => { setTitle(e.target.value); setHash('') }} placeholder="AI Study Assistant" required /></label>
            <label className="block font-medium text-slate-700">Description<textarea className={field + ' mt-2'} value={description} onChange={e => { setDescription(e.target.value); setHash('') }} rows={3} required /></label>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block font-medium text-slate-700">Funding goal (STC)<input className={field + ' mt-2'} inputMode="decimal" value={goal} onChange={e => { setGoal(e.target.value); setHash('') }} required /></label>
              <label className="block font-medium text-slate-700">Funding duration (days)<input className={field + ' mt-2'} type="number" min={1} max={365} step={1} value={days} onChange={e => { setDays(e.target.value); setHash('') }} required /></label>
            </div>
            <div className="flex flex-wrap gap-3 items-center justify-between border-t border-slate-100 pt-5">
              <div><h3 className="text-xl font-bold text-slate-900">Milestone plan</h3><p className="text-sm text-slate-500">1–20 milestones · total must equal 100%</p></div>
              <button type="button" onClick={addRow} disabled={rows.length >= 20} className="rounded-xl bg-blue-50 text-blue-700 px-4 py-2 font-medium disabled:opacity-50">+ Add milestone</button>
            </div>
            {rows.map((row, i) => (
              <div key={row.id} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center justify-between gap-2 mb-3"><span className="font-semibold text-blue-700">Milestone {i + 1}</span><button type="button" onClick={() => removeRow(row.id)} disabled={rows.length <= 1} className="text-red-600 text-sm font-medium disabled:opacity-40">Remove</button></div>
                <div className="grid sm:grid-cols-[2fr_1fr] gap-3">
                  <label className="text-sm text-slate-600">Title<input required className={field + ' mt-1'} value={row.title} onChange={e => update(row.id, { title: e.target.value })} placeholder="Development" /></label>
                  <label className="text-sm text-slate-600">Share (%)<input required inputMode="decimal" className={field + ' mt-1'} value={row.percent} onChange={e => update(row.id, { percent: e.target.value })} /></label>
                </div>
                <p className="mt-3 text-sm text-slate-600 break-all">Estimated allocation at goal: <strong>{shares[i] !== null && goalUnits > 0n ? formatSTC(goalUnits * BigInt(shares[i]!) / 10000n) + ' STC' : '—'}</strong></p>
              </div>
            ))}
          </fieldset>
          <div aria-live="polite" className={'rounded-xl p-4 ' + (validShares ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800')}>
            <div className="flex justify-between gap-3 font-semibold"><span>Allocated funding</span><span>{(total / 100).toFixed(2)}%</span></div>
            <div className="h-2 mt-3 bg-white rounded-full overflow-hidden"><div className={'h-full rounded-full ' + (validShares ? 'bg-green-500' : 'bg-amber-500')} style={{ width: `${Math.min(total / 100, 100)}%` }} /></div>
            <p className="text-sm mt-2">{validShares ? 'Milestone percentages are valid.' : 'Each share must be positive, with up to two decimals, and total 100%.'}</p>
          </div>
          <p className="text-sm text-slate-500">Allocations are estimates at the funding goal. Actual payouts depend on the final amount raised and governance approval.</p>
          {configured && !address && <p className="text-sm text-amber-700">Connect your wallet on Sepolia to create a project.</p>}
          {error && <p role="alert" className="rounded-xl bg-red-50 text-red-700 p-4 break-words">{error}</p>}
          {hash && <div className="rounded-xl bg-green-50 text-green-700 p-4">Project created successfully. <a className="underline" href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" rel="noopener noreferrer">View transaction</a></div>}
          <button type="submit" disabled={!valid || !address || !configured || pending} className="w-full rounded-xl bg-blue-600 text-white font-semibold py-3 disabled:opacity-50 disabled:cursor-not-allowed">{pending ? 'Waiting for confirmation…' : !configured ? 'Create project — available after deployment' : 'Create V2 project'}</button>
        </form>
      </div>
    </section>
  )
}
