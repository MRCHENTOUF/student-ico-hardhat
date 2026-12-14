import { useEffect, useRef, useState } from 'react'
import { BrowserProvider, parseUnits } from 'ethers'
import type { FormEvent } from 'react'
import { formatSTC, getV2Projects, isV2Configured } from '../services/crowdfundingV2'
import type { V2Project } from '../services/crowdfundingV2'
import MilestoneTimeline from './MilestoneTimeline'

type Props = {
  address: string
  refreshVersion: number
  onFund: (projectId: bigint, amount: string) => Promise<string>
  onTransactionConfirmed: () => Promise<void>
}
const PAGE_SIZE = 6
const demo: V2Project = {
  id: 1n, creator: '', title: 'AI Study Assistant V2',
  description: 'An AI-powered learning platform with milestone-based funding.',
  goal: parseUnits('1000', 18), raised: parseUnits('600', 18),
  deadline: 0n, released: 0n, refunded: 0n, cancelled: false,
  remaining: parseUnits('600', 18),
}

function projectStatus(project: V2Project, chainTime: bigint) {
  if (project.cancelled) return 'Cancelled'
  if (chainTime < project.deadline) return 'Funding open'
  if (project.raised < project.goal) return 'Funding failed'
  if (project.remaining === 0n) return 'Completed'
  return 'In progress'
}

function ProjectCard({ project, chainTime, address, onFund, refreshVersion, preview = false, onProjectChanged }: {
  project: V2Project
  chainTime: bigint
  address: string
  onFund: Props['onFund']
  refreshVersion: string
  preview?: boolean
  onProjectChanged?: () => void
}) {
  const [amount, setAmount] = useState('1')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [hash, setHash] = useState('')
  const busy = useRef(false)
  const status = preview ? 'Demo · funding open' : projectStatus(project, chainTime)
  const progress = project.goal > 0n ? project.raised * 100n / project.goal : 0n
  const width = Number(progress > 100n ? 100n : progress)
  const isCreator = !!address && address.toLowerCase() === project.creator.toLowerCase()
  const canFund = !preview && !!address && status === 'Funding open'
  let validAmount = false
  try { validAmount = parseUnits(amount.trim(), 18) > 0n } catch { /* invalid input */ }
  async function fund(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canFund || !validAmount || busy.current) return
    busy.current = true
    setPending(true); setError(''); setHash('')
    try { setHash(await onFund(project.id, amount.trim())) }
    catch (err) { setError(err instanceof Error ? err.message : 'Funding failed.') }
    finally { busy.current = false; setPending(false) }
  }
  return (
    <article className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm min-w-0">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="rounded-full bg-blue-50 text-blue-700 text-xs font-semibold px-3 py-1">V2 · {preview ? 'Example' : `#${project.id.toString()}`}</span>
        <span className={`rounded-full text-xs font-semibold px-3 py-1 ${status === 'Cancelled' || status === 'Funding failed' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>{status}</span>
      </div>
      {isCreator && !preview && <p className="text-xs text-blue-700 mt-3 font-medium">My Project</p>}
      <h3 className="text-xl font-bold text-slate-900 mt-4 break-words">{project.title}</h3>
      <p className="text-sm text-slate-500 mt-2 break-words">{project.description}</p>
      <p className="text-xs text-slate-500 mt-4 break-all" title={project.creator}>Creator: {preview ? 'Demo account' : `${project.creator.slice(0, 6)}…${project.creator.slice(-4)}`}</p>
      <p className="text-xs text-slate-500 mt-2">Funding deadline: {preview ? 'Illustrative only' : new Date(Number(project.deadline) * 1000).toLocaleString('en-GB')}</p>
      <div className="mt-5 flex justify-between gap-2 text-sm"><span className="font-bold break-all">{formatSTC(project.raised)} STC</span><span>{progress.toString()}%</span></div>
      <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden mt-2"><div className="h-full bg-blue-600 rounded-full" style={{ width: `${width}%` }} /></div>
      <p className="text-xs text-slate-500 mt-2 break-all">Goal: {formatSTC(project.goal)} STC</p>
      <dl className="mt-5 grid grid-cols-1 gap-2 text-sm bg-slate-50 rounded-xl p-4">
        {([['In escrow', project.remaining], ['Released', project.released], ['Refunded', project.refunded]] as const).map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-slate-500">{label}</dt><dd className="font-semibold text-right break-all">{formatSTC(value)} STC</dd></div>)}
      </dl>
      {preview ? <p className="text-xs text-amber-700 mt-4">Sample data only. Not registered on blockchain.</p> : null}
      <form onSubmit={fund} className="mt-5 border-t border-slate-100 pt-4 space-y-3">
        <label className="block text-sm font-medium text-slate-700">Contribution (STC)
          <input aria-label="Contribution in STC" inputMode="decimal" className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2 disabled:opacity-60" value={amount} onChange={e => { setAmount(e.target.value); setError('') }} disabled={!canFund || pending} />
        </label>
        <button type="submit" disabled={!canFund || !validAmount || pending} className="w-full rounded-xl bg-blue-600 text-white font-semibold py-3 disabled:opacity-50 disabled:cursor-not-allowed">{pending ? 'Confirming transaction…' : preview ? 'Funding unavailable in preview' : canFund ? 'Fund project' : 'Funding closed'}</button>
        {canFund && <p className="text-xs text-slate-500">Funding can require approval and contribution transactions.</p>}
        {error && <p role="alert" className="text-sm text-red-700 break-words">{error}</p>}
        {hash && <p role="status" className="text-sm text-green-700">Funding confirmed. <a href={`https://sepolia.etherscan.io/tx/${hash}`} target="_blank" rel="noopener noreferrer" className="underline">View transaction</a></p>}
      </form>
      <MilestoneTimeline project={project} address={address} refreshVersion={refreshVersion} preview={preview} onProjectChanged={onProjectChanged} />
    </article>
  )
}

export default function MilestoneProjects({ address, refreshVersion, onFund, onTransactionConfirmed }: Props) {
  const configured = isV2Configured()
  const [projects, setProjects] = useState<V2Project[]>([])
  const [count, setCount] = useState(0n)
  const [chainTime, setChainTime] = useState(0n)
  const [page, setPage] = useState(0n)
  const [refresh, setRefresh] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let cancelled = false
    if (!configured || !address || !window.ethereum) return
    async function load() {
      setLoading(true); setError('')
      try {
        if (!window.ethereum) throw new Error('Wallet provider not available.')
        const data = await getV2Projects(new BrowserProvider(window.ethereum), page * BigInt(PAGE_SIZE), PAGE_SIZE)
        if (!cancelled) { setProjects(data.projects); setCount(data.count); setChainTime(data.chainTime) }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to read V2 projects.')
      } finally { if (!cancelled) setLoading(false) }
    }
    void load()
    return () => { cancelled = true }
  }, [address, configured, page, refresh, refreshVersion])
  return (
    <section id="projects-v2" className="bg-slate-50 py-16">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-wrap justify-between items-end gap-4 mb-6">
          <div><p className="text-blue-600 font-semibold mb-2">MILESTONE CROWDFUNDING · V2</p><h2 className="text-3xl md:text-4xl font-bold text-slate-900">Milestone Projects</h2><p className="text-slate-500 mt-3">Explore projects with escrow and contributor-controlled releases.</p></div>
          <div className="flex gap-2 flex-wrap"><button type="button" className="rounded-xl bg-white border border-slate-200 px-4 py-3 text-blue-700 font-medium disabled:opacity-50" disabled={!configured || !address || loading} onClick={() => setRefresh(v => v + 1)}>Refresh</button><a className="rounded-xl bg-blue-600 text-white px-4 py-3 font-medium" href="#create-project-v2">Create milestone project</a></div>
        </div>
        {!configured ? <><p className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Preview mode — V2 has not been configured. The card below is an illustrative example; transactions are disabled.</p><div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6"><ProjectCard project={demo} chainTime={0n} address="" onFund={onFund} refreshVersion="preview" preview /></div></> : !address ? <p className="bg-white rounded-2xl p-6 text-slate-500">Connect your wallet on Sepolia to explore V2 projects.</p> : <>
          <p className="text-sm text-slate-500 mb-4">{count.toString()} on-chain projects{chainTime > 0n ? ` · Blockchain snapshot: ${new Date(Number(chainTime) * 1000).toLocaleString('en-GB')}` : ''}</p>
          {error && <p role="alert" className="mb-4 bg-red-50 text-red-700 p-4 rounded-xl break-words">{error}</p>}
          {loading && <p role="status" className="mb-4 text-blue-700">Loading blockchain projects…</p>}
          {!error && !loading && projects.length === 0 && <p className="bg-white rounded-2xl p-8 text-slate-500">No milestone projects on this page.</p>}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">{!error && projects.map(project => <ProjectCard key={project.id.toString()} project={project} chainTime={chainTime} address={address} onFund={onFund} refreshVersion={`${refreshVersion}:${refresh}:${chainTime}`} onProjectChanged={() => { setRefresh(v => v + 1); void onTransactionConfirmed() }} />)}</div>
          {count > BigInt(PAGE_SIZE) && <div className="flex gap-4 items-center mt-6"><button className="rounded-xl border px-4 py-2 disabled:opacity-40" disabled={loading || page === 0n} onClick={() => setPage(p => p - 1n)}>Previous</button><span>Page {(page + 1n).toString()}</span><button className="rounded-xl border px-4 py-2 disabled:opacity-40" disabled={loading || (page + 1n) * BigInt(PAGE_SIZE) >= count} onClick={() => setPage(p => p + 1n)}>Next</button></div>}
        </>}
      </div>
    </section>
  )
}
