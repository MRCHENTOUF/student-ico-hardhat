import { useEffect, useState } from 'react'
import { BrowserProvider, formatUnits, parseUnits } from 'ethers'
import { Rocket, Coins, Wallet, RotateCw, LoaderCircle } from 'lucide-react'
import { getProjects, getContribution } from '../services/crowdfunding'
import { getV2Activity } from '../services/crowdfundingV2'

type Props = { address: string; refreshVersion: number }
type Row = {
  version: 'V1' | 'V2'
  id: string
  title: string
  creator: string
  status: string
  raised: bigint
  contribution: bigint
  receivable: bigint
  refundable: bigint
  deadline: bigint
}
type Snapshot = { rows: Row[]; timestamps: string[]; warnings: string[] }

async function readLegacy(provider: BrowserProvider, address: string) {
  const projects = await getProjects(provider)
  const block = await provider.getBlock('latest')
  if (!block) throw new Error('Unable to read blockchain time.')
  const rows: Row[] = []
  for (const project of projects) {
    const contribution = parseUnits(await getContribution(provider, project.id, address), 18)
    const own = project.creator.toLowerCase() === address.toLowerCase()
    if (!own && contribution === 0n) continue
    const raised = parseUnits(project.raised, 18)
    const expired = block.timestamp >= project.deadline
    const success = raised >= parseUnits(project.goal, 18)
    const status = project.claimed ? 'Completed' : !expired ? 'Funding open' : success ? 'Successful' : 'Funding failed'
    rows.push({ version: 'V1', id: String(project.id), title: project.title, creator: project.creator,
      status, raised, contribution, deadline: BigInt(project.deadline),
      receivable: own && status === 'Successful' ? raised : 0n,
      refundable: status === 'Funding failed' ? contribution : 0n })
  }
  return { rows, chainTime: BigInt(block.timestamp) }
}

async function readMilestones(provider: BrowserProvider, address: string) {
  const data = await getV2Activity(provider, address)
  const rows: Row[] = data.rows.map(({ project, contribution, refundable, releasable }) => {
    const status = project.cancelled ? 'Cancelled' : data.chainTime < project.deadline ? 'Funding open'
      : project.raised < project.goal ? 'Funding failed' : project.remaining === 0n ? 'Completed' : 'In progress'
    return { version: 'V2', id: project.id.toString(), title: project.title, creator: project.creator,
      status, raised: project.raised, contribution, receivable: releasable, refundable, deadline: project.deadline }
  })
  return { rows, chainTime: data.chainTime }
}

const stc = (value: bigint) => `${formatUnits(value, 18)} STC`
const date = (value: bigint) => new Date(Number(value) * 1000).toLocaleString('en-GB')

export default function MyProjects({ address, refreshVersion }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setSnapshot(null); setError('')
      if (!address || !window.ethereum) { setLoading(false); return }
      setLoading(true)
      try {
        const provider = new BrowserProvider(window.ethereum)
        const results = await Promise.allSettled([readMilestones(provider, address), readLegacy(provider, address)])
        const rows: Row[] = []
        const warnings: string[] = []
        const timestamps: string[] = []
        results.forEach((result, index) => {
          const label = index === 0 ? 'V2' : 'V1'
          if (result.status === 'fulfilled') {
            rows.push(...result.value.rows)
            timestamps.push(`${label}: ${date(result.value.chainTime)}`)
          } else {
            const reason: unknown = result.reason
            warnings.push(`${label}: ${reason instanceof Error ? reason.message : 'Unable to read activity.'}`)
          }
        })
        const accounts: string[] = await provider.send('eth_accounts', [])
        const chain = await provider.send('eth_chainId', [])
        if (accounts[0]?.toLowerCase() !== address.toLowerCase() || BigInt(chain) !== 11155111n) {
          throw new Error('Wallet or network changed. Refresh after reconnecting to Sepolia.')
        }
        if (!cancelled) setSnapshot({ rows, warnings, timestamps })
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load crowdfunding activity.')
      } finally { if (!cancelled) setLoading(false) }
    }
    void load()
    return () => { cancelled = true }
  }, [address, refreshVersion, refresh])

  const rows = snapshot?.rows ?? []
  const owned = rows.filter(row => row.creator.toLowerCase() === address.toLowerCase())
  const supported = rows.filter(row => row.contribution > 0n)
  const raised = owned.reduce((sum, row) => sum + row.raised, 0n)
  const contributed = supported.reduce((sum, row) => sum + row.contribution, 0n)
  const receivable = owned.reduce((sum, row) => sum + row.receivable, 0n)
  const refundable = supported.reduce((sum, row) => sum + row.refundable, 0n)
  const metrics = [
    { label: 'My projects', value: String(owned.length), icon: Rocket },
    { label: 'Projects supported', value: String(supported.length), icon: Wallet },
    { label: 'Total raised', value: stc(raised), icon: Coins },
    { label: 'Recorded contributions', value: stc(contributed), icon: Coins },
    { label: 'Available to receive', value: stc(receivable), icon: Wallet },
    { label: 'Available refunds', value: stc(refundable), icon: RotateCw },
  ]

  function renderTable(items: Row[], contributions: boolean) {
    if (!items.length) return <p className="text-sm text-slate-500 py-6">No matching projects in the loaded data.</p>
    return <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="bg-slate-50 text-slate-500"><tr>
        <th className="p-3">Project</th><th className="p-3">Status</th>
        <th className="p-3">{contributions ? 'Your contribution' : 'Total raised'}</th>
        <th className="p-3">{contributions ? 'Refund available' : 'Available to receive'}</th>
        <th className="p-3">Funding deadline</th><th className="p-3">Actions</th>
      </tr></thead>
      <tbody>{items.map(row => <tr key={`${row.version}:${row.id}`} className="border-b border-slate-100 align-top">
        <td className="p-3 font-medium break-words"><span className={`mr-2 rounded-full px-2 py-1 text-xs ${row.version === 'V2' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>{row.version}</span>#{row.id} — {row.title}</td>
        <td className="p-3">{row.status}</td><td className="p-3 break-all">{stc(contributions ? row.contribution : row.raised)}</td>
        <td className="p-3 break-all">{stc(contributions ? row.refundable : row.receivable)}</td>
        <td className="p-3 whitespace-nowrap">{date(row.deadline)}</td>
        <td className="p-3"><a className="text-blue-700 font-medium underline" href={row.version === 'V2' ? '#projects-v2' : '#legacy-projects'}>View {row.version} projects</a></td>
      </tr>)}</tbody>
    </table></div>
  }

  return <section id="my-projects" className="max-w-7xl mx-auto px-6 pb-10 scroll-mt-24">
    <div className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div><p className="text-xs font-semibold text-blue-700 mb-2">PERSONAL DASHBOARD</p><h2 className="text-2xl font-bold text-slate-900">My Crowdfunding Activity</h2><p className="text-sm text-slate-500 mt-1">Milestone projects and existing legacy activity in one place.</p></div>
        <button type="button" disabled={!address || loading} onClick={() => setRefresh(v => v + 1)} className="flex items-center gap-2 bg-blue-50 text-blue-700 px-4 py-2 rounded-xl font-medium disabled:opacity-50"><RotateCw size={16} /> Refresh</button>
      </div>
      {!address ? <p className="text-center text-slate-500 py-8">Connect your wallet on Sepolia to view your activity.</p>
      : loading ? <div role="status" className="flex items-center justify-center gap-2 py-8 text-slate-500"><LoaderCircle size={20} className="animate-spin" /> Loading crowdfunding activity...</div>
      : error ? <p role="alert" className="bg-red-50 text-red-700 rounded-xl p-4 break-words">{error}</p>
      : snapshot ? <>
        {snapshot.warnings.length > 0 && <div role="alert" className="mb-5 rounded-xl bg-amber-50 text-amber-800 p-4 text-sm break-words"><strong>{snapshot.timestamps.length ? 'Partial data — totals cover only the loaded contract.' : 'Neither contract could be loaded.'}</strong>{snapshot.warnings.map(warning => <p key={warning} className="mt-1">{warning}</p>)}</div>}
        {snapshot.timestamps.length > 0 && <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">{metrics.map(({ label, value, icon: Icon }) => <div key={label} className="border border-slate-200 rounded-2xl p-5"><Icon size={22} className="text-blue-600 mb-3" /><p className="text-sm text-slate-500">{label}</p><p className="text-xl font-bold text-slate-900 mt-1 break-all">{value}</p></div>)}</div>
          <div className="mt-8"><h3 className="text-lg font-bold mb-3">My Projects</h3>{renderTable(owned, false)}</div>
          <div className="mt-8"><h3 className="text-lg font-bold mb-3">My Contributions</h3>{renderTable(supported, true)}</div>
          <p className="text-xs text-slate-500 mt-5">Total raised is historical funding. Recorded contributions exclude contributions already refunded. Available to receive combines eligible V1 claims and the next approved V2 milestone for your own projects. Refund amounts and eligibility may change before confirmation. Snapshot times: {snapshot.timestamps.join(' · ')}.</p>
        </>}
      </> : null}
      <div className="flex flex-wrap gap-4 mt-5 text-sm font-semibold text-blue-600"><a href="#projects-v2">Explore milestone projects →</a><a href="#legacy-projects">Manage existing V1 projects →</a></div>
    </div>
  </section>
}
