import { useEffect, useState } from 'react'
import { BrowserProvider, formatUnits, parseUnits } from 'ethers'
import { Rocket, Coins, Wallet, RotateCw, LoaderCircle } from 'lucide-react'
import { getProjects, getContribution } from '../services/crowdfunding'
import type { StudentProject } from '../services/crowdfunding'

type Props = {
  address: string
  refreshVersion: number
}

type ProjectRow = {
  project: StudentProject
  contribution: bigint
}

type Snapshot = {
  rows: ProjectRow[]
  timestamp: number
}

function MyProjects({ address, refreshVersion }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setSnapshot(null)
      setError('')
      if (!address || !window.ethereum) {
        setLoading(false)
        return
      }
      setLoading(true)
      try {
        const provider = new BrowserProvider(window.ethereum)
        const projects = await getProjects(provider)
        const rows: ProjectRow[] = []

        for (const project of projects) {
          if (cancelled) return
          const contribution = await getContribution(provider, project.id, address)
          rows.push({ project, contribution: parseUnits(contribution, 18) })
        }

        const block = await provider.getBlock('latest')
        if (!block) throw new Error('Unable to read blockchain time.')
        const network = await provider.getNetwork()
        if (network.chainId !== 11155111n) throw new Error('Please switch to Sepolia network.')
        if (!cancelled) setSnapshot({ rows, timestamp: block.timestamp })
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load project dashboard.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => { cancelled = true }
  }, [address, refreshVersion, refresh])

  const rows = snapshot?.rows ?? []
  const timestamp = snapshot?.timestamp ?? 0
  const myProjects = rows.filter(({ project }) => project.creator.toLowerCase() === address.toLowerCase())
  const myContributions = rows.filter(({ contribution }) => contribution > 0n)

  function status(project: StudentProject) {
    if (project.claimed) return 'Completed'
    if (timestamp < project.deadline) return 'Active'
    return parseUnits(project.raised, 18) >= parseUnits(project.goal, 18) ? 'Successful' : 'Failed'
  }

  const totalRaised = myProjects.reduce((sum, { project }) => sum + parseUnits(project.raised, 18), 0n)
  const totalContributed = myContributions.reduce((sum, { contribution }) => sum + contribution, 0n)
  const claimable = myProjects.reduce((sum, { project }) =>
    status(project) === 'Successful' ? sum + parseUnits(project.raised, 18) : sum, 0n)
  const refundable = myContributions.reduce((sum, { project, contribution }) =>
    status(project) === 'Failed' ? sum + contribution : sum, 0n)

  const metrics = [
    { label: 'My Projects', value: String(myProjects.length), icon: Rocket },
    { label: 'Projects Supported', value: String(myContributions.length), icon: Wallet },
    { label: 'Total Raised', value: `${formatUnits(totalRaised, 18)} STC`, icon: Coins },
    { label: 'Total Contributions', value: `${formatUnits(totalContributed, 18)} STC`, icon: Coins },
    { label: 'Available to Claim', value: `${formatUnits(claimable, 18)} STC`, icon: Wallet },
    { label: 'Available Refunds', value: `${formatUnits(refundable, 18)} STC`, icon: RotateCw }
  ]

  function renderTable(items: ProjectRow[], showContribution: boolean) {
    if (!items.length) return <p className="text-sm text-slate-500 py-6">No projects to display.</p>
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="p-3">Project</th>
              <th className="p-3">Status</th>
              <th className="p-3">{showContribution ? 'Your contribution' : 'Total raised'}</th>
              <th className="p-3">Deadline</th>
            </tr>
          </thead>
          <tbody>
            {items.map(({ project, contribution }) => (
              <tr key={project.id} className="border-b border-slate-100">
                <td className="p-3 font-medium break-words">#{project.id} — {project.title}</td>
                <td className="p-3"><span className="bg-slate-100 rounded-full px-3 py-1">{status(project)}</span></td>
                <td className="p-3">{showContribution ? formatUnits(contribution, 18) : project.raised} STC</td>
                <td className="p-3 whitespace-nowrap">{new Date(project.deadline * 1000).toLocaleString('en-GB')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <section id="my-projects" className="max-w-7xl mx-auto px-6 pb-10">
      <div className="bg-white border border-slate-200 rounded-3xl p-6 md:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">My Crowdfunding Activity</h2>
            <p className="text-sm text-slate-500 mt-1">Manage and track your Sepolia projects and contributions.</p>
          </div>
          <button type="button" disabled={!address || loading} onClick={() => setRefresh(v => v + 1)} className="flex items-center gap-2 bg-blue-50 text-blue-700 px-4 py-2 rounded-xl font-medium disabled:opacity-50">
            <RotateCw size={16} /> Refresh
          </button>
        </div>

        {!address ? (
          <p className="text-center text-slate-500 py-8">Connect your wallet on Sepolia to view your activity.</p>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-slate-500"><LoaderCircle size={20} className="animate-spin" /> Loading crowdfunding activity...</div>
        ) : error ? (
          <p role="alert" className="bg-red-50 text-red-700 rounded-xl p-4 break-words">{error}</p>
        ) : snapshot ? (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {metrics.map(({ label, value, icon: Icon }) => (
                <div key={label} className="border border-slate-200 rounded-2xl p-5">
                  <Icon size={22} className="text-blue-600 mb-3" />
                  <p className="text-sm text-slate-500">{label}</p>
                  <p className="text-xl font-bold text-slate-900 mt-1 break-all">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-8">
              <h3 className="text-lg font-bold mb-3">My Projects</h3>
              {renderTable(myProjects, false)}
            </div>
            <div className="mt-8">
              <h3 className="text-lg font-bold mb-3">My Contributions</h3>
              {renderTable(myContributions, true)}
            </div>
            <p className="text-xs text-slate-500 mt-5">Total raised is historical funding. Contributions reflect amounts currently recorded by the contract, excluding refunded amounts. Eligibility is based on blockchain time at the last refresh: {new Date(timestamp * 1000).toLocaleString('en-GB')}.</p>
            <a href="#projects" className="inline-block text-sm font-semibold text-blue-600 mt-3">Explore projects to claim funds or request a refund →</a>
          </>
        ) : null}
      </div>
    </section>
  )
}

export default MyProjects
