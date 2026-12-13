import { useState, useEffect } from 'react'
import { BrowserProvider, parseUnits } from 'ethers'
import { Rocket, LoaderCircle, CalendarDays, Wallet, PlusCircle } from 'lucide-react'

import FundProject from './FundProject'
import ProjectActions from './ProjectActions'
import { getProjects } from '../services/crowdfunding'
import type { StudentProject } from '../services/crowdfunding'

type FeaturedProjectsProps = {
  address: string
  refreshVersion: number
  onFund: (projectId: number, amount: string) => Promise<string>
  onClaim: (projectId: number) => Promise<string>
  onRefund: (projectId: number) => Promise<string>
}

function FeaturedProjects({
  address,
  refreshVersion,
  onFund,
  onClaim,
  onRefund
}: FeaturedProjectsProps) {
  const [projects, setProjects] = useState<StudentProject[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))

  // Refresh the displayed deadline status every 30 seconds.
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Math.floor(Date.now() / 1000))
    }, 30000)

    return () => clearInterval(timer)
  }, [])

  // Keep cards mounted while refreshing so transaction messages remain visible.
  useEffect(() => {
    let cancelled = false

    async function loadProjects() {
      setError('')
      setLoading(false)

      if (!address || !window.ethereum) {
        setProjects([])
        return
      }

      setLoading(true)
      try {
        const provider = new BrowserProvider(window.ethereum)
        const data = await getProjects(provider)
        if (!cancelled) setProjects(data)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load projects.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadProjects()
    return () => { cancelled = true }
  }, [address, refreshVersion])

  return (
    <section id="projects" className="bg-white py-20">
      <div className="max-w-7xl mx-auto px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-blue-600 font-semibold mb-2">DISCOVER INNOVATION</p>
            <h2 className="text-4xl font-bold text-slate-900">Featured Projects</h2>
            <p className="text-slate-500 mt-3">Explore real projects registered on the blockchain.</p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="bg-green-100 text-green-700 px-4 py-2 rounded-full text-sm">
              {projects.length} On-chain Projects
            </span>
            <a href="#create-project" className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-3 rounded-xl font-medium">
              <PlusCircle size={18} /> Create Project
            </a>
          </div>
        </div>

        {loading && projects.length > 0 && (
          <div className="flex items-center gap-2 text-sm text-blue-600 mb-4">
            <LoaderCircle size={16} className="animate-spin" /> Updating projects...
          </div>
        )}

        {error && projects.length > 0 && (
          <div role="alert" className="bg-red-50 text-red-600 rounded-xl p-4 mb-4 break-words">
            Unable to refresh projects: {error}
          </div>
        )}

        {!address ? (
          <div className="text-center bg-slate-50 rounded-2xl p-12">
            <Wallet className="mx-auto text-blue-600 mb-4" size={32} />
            <p className="text-slate-500">Connect your wallet on Sepolia to explore projects.</p>
          </div>
        ) : loading && projects.length === 0 ? (
          <div className="flex items-center justify-center gap-3 py-12">
            <LoaderCircle className="animate-spin text-blue-600" /> Loading blockchain projects...
          </div>
        ) : error && projects.length === 0 ? (
          <div role="alert" className="bg-red-50 text-red-600 rounded-xl p-6 text-center break-words">{error}</div>
        ) : projects.length === 0 ? (
          <div className="text-center bg-slate-50 rounded-2xl p-12">
            <Rocket className="mx-auto text-blue-600 mb-4" size={36} />
            <h3 className="text-xl font-bold">No projects yet</h3>
            <p className="text-slate-500 mt-3">Be the first student to launch a project.</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {projects.map(project => {
              const goal = parseUnits(project.goal, 18)
              const raised = parseUnits(project.raised, 18)
              const progress = goal > 0n ? raised * 100n / goal : 0n
              const barWidth = Number(progress > 100n ? 100n : progress)
              const expired = now >= project.deadline
              const goalReached = raised >= goal
              const isCreator = address.toLowerCase() === project.creator.toLowerCase()
              const status = project.claimed ? 'Completed' : expired ? (goalReached ? 'Successful' : 'Failed') : 'Active'

              return (
                <article key={project.id} className="border border-slate-200 rounded-3xl p-6 hover:shadow-xl transition">
                  <div className="flex items-start justify-between">
                    <div className="bg-blue-100 text-blue-600 w-16 h-16 rounded-2xl flex items-center justify-center">
                      <Rocket size={30} />
                    </div>
                    <span className={`px-3 py-1 rounded-full text-xs font-semibold ${status === 'Failed' ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'}`}>
                      {status}
                    </span>
                  </div>

                  <p className="text-sm text-blue-600 font-medium mt-5">Project #{project.id}</p>
                  {isCreator && (
                    <span className="inline-block mt-2 bg-blue-50 text-blue-700 text-xs px-3 py-1 rounded-full">My Project</span>
                  )}
                  <h3 className="text-xl font-bold text-slate-900 mt-2 break-words">{project.title}</h3>
                  <p className="text-slate-500 text-sm leading-relaxed mt-3 min-h-16 break-words">{project.description}</p>

                  <div title={project.creator} className="flex items-center gap-2 mt-5 text-sm text-slate-500">
                    <Wallet size={16} /> Creator: {project.creator.slice(0, 6)}...{project.creator.slice(-4)}
                  </div>
                  <div className="flex items-center gap-2 mt-3 text-sm text-slate-500">
                    <CalendarDays size={16} /> Deadline: {new Date(project.deadline * 1000).toLocaleString('en-GB')}
                  </div>

                  <div className="mt-6">
                    <div className="flex justify-between gap-2 text-sm mb-2">
                      <span className="font-semibold text-slate-900 break-all">{project.raised} STC</span>
                      <span className="text-slate-500">{progress.toString()}%</span>
                    </div>
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full transition-all duration-500" style={{ width: `${barWidth}%` }} />
                    </div>
                    <p className="text-sm text-slate-500 mt-2 break-all">Goal: {project.goal} STC</p>
                    {goalReached && <p className="text-sm text-green-600 font-semibold mt-2">Funding Goal Reached!</p>}
                  </div>

                  <FundProject projectId={project.id} expired={expired || project.claimed} onFund={onFund} />

                  {/* Read contributions and show the eligible claim/refund action. */}
                  <ProjectActions
                    project={project}
                    address={address}
                    expired={expired}
                    refreshVersion={refreshVersion}
                    onClaim={onClaim}
                    onRefund={onRefund}
                  />
                </article>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}

export default FeaturedProjects
