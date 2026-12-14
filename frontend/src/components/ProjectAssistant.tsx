import { useState } from 'react'
import { parseUnits, formatUnits } from 'ethers'
import { analyzeProject, estimateCommission } from '../services/projectAssistant'

export default function ProjectAssistant() {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [result, setResult] = useState<ReturnType<typeof analyzeProject> | null>(null)
  const [gross, setGross] = useState('1000')
  let estimate: ReturnType<typeof estimateCommission> | null = null
  try { if (gross.trim()) estimate = estimateCommission(parseUnits(gross, 18)) } catch { /* Invalid input */ }
  return (
    <section id="project-assistant" className="bg-white py-16 scroll-mt-24">
      <div className="max-w-7xl mx-auto px-6">
        <p className="text-blue-600 font-semibold text-sm mb-2">PROJECT PLANNING LAB</p>
        <h2 className="text-3xl font-bold text-slate-900">AI Project Assistant & Platform Fee</h2>
        <p className="text-slate-500 mt-2 mb-8">Prepare a project before submitting it to the milestone crowdfunding platform.</p>
        <div className="grid lg:grid-cols-2 gap-6 items-start">
          <div className="border border-slate-200 rounded-3xl p-6 shadow-sm">
            <h3 className="font-bold text-xl text-slate-900">AI Project Assistant</h3>
            <p className="text-sm text-slate-500 mt-2">Experimental Naive Bayes text classifier + rule-based planning suggestions. English input. Trained on 20 illustrative examples, not historical funding data.</p>
            <form className="mt-5 space-y-4" onSubmit={event => { event.preventDefault(); setResult(analyzeProject(title, description)) }}>
              <label className="block text-sm font-medium text-slate-700">Project title
                <input required maxLength={150} value={title} onChange={event => { setTitle(event.target.value); setResult(null) }} placeholder="AI Study Assistant" className="block w-full border border-slate-200 rounded-xl p-3 mt-2" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Project description
                <textarea required maxLength={2000} rows={4} value={description} onChange={event => { setDescription(event.target.value); setResult(null) }} placeholder="A learning platform for students to prepare exams..." className="block w-full border border-slate-200 rounded-xl p-3 mt-2" />
              </label>
              <button disabled={!title.trim() || !description.trim()} className="w-full rounded-xl bg-blue-600 text-white py-3 font-semibold disabled:opacity-50">Analyze project</button>
            </form>
            {result && <div className="mt-5 space-y-4" aria-live="polite">
              <div className="bg-blue-50 rounded-xl p-4 text-blue-800"><span className="text-sm">Suggested category</span><p className="font-bold text-xl">{result.category}</p></div>
              <div><h4 className="font-semibold text-slate-900 mb-2">Suggested milestone plan</h4>{result.milestones.map(item => <div key={item.name} className="flex justify-between gap-3 text-sm border-b border-slate-100 py-2"><span>{item.name}</span><strong>{item.share}%</strong></div>)}</div>
              <div><h4 className="font-semibold text-slate-900 mb-2">Planning recommendations</h4><ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">{result.tips.map(tip => <li key={tip}>{tip}</li>)}</ul></div>
              <p className="text-xs text-slate-500">Suggestions only. Review and enter your plan in the creation form. No success probability, investment assessment or automatic blockchain action.</p>
            </div>}
          </div>
          <div className="border border-slate-200 rounded-3xl p-6 shadow-sm">
            <h3 className="font-bold text-xl text-slate-900">Platform Fee · V3 Preview</h3>
            <p className="mt-2 text-sm text-slate-500">Proposed fixed 2% fee on approved milestone releases only. No fee on contributions or refunds.</p>
            <div className="mt-5 p-3 text-sm bg-amber-50 rounded-xl text-amber-800">Simulation only. The deployed V2 contract has no platform fee. V3 must be tested and separately deployed before fees can apply.</div>
            <label className="block mt-5 text-sm font-medium text-slate-700">Total gross amount released (STC)
              <input inputMode="decimal" type="text" value={gross} maxLength={60} onChange={event => setGross(event.target.value)} className="block w-full mt-2 rounded-xl border border-slate-200 p-3" />
            </label>
            {estimate ? <div className="mt-5 space-y-3" aria-live="polite">
              <div className="bg-slate-50 rounded-xl p-4"><p className="text-sm text-slate-500">Platform fee (2%)</p><p className="text-2xl font-bold break-all">{formatUnits(estimate.fee, 18)} STC</p></div>
              <div className="bg-green-50 rounded-xl p-4"><p className="text-sm text-green-700">Net to project creator (98%, before rounding)</p><p className="text-2xl font-bold text-green-800 break-all">{formatUnits(estimate.net, 18)} STC</p></div>
            </div> : <p className="mt-3 text-sm text-red-600">Enter a valid nonnegative STC amount (up to 18 decimals).</p>}
          </div>
        </div>
      </div>
    </section>
  )
}
