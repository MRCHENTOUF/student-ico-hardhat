import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

type Props = {
  preview?: boolean
  onSubmit?: (proof: string) => Promise<string>
}

export default function EvidenceSubmission({ preview = false, onSubmit }: Props) {
  const [proof, setProof] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const busy = useRef(false)
  const value = proof.trim()
  const bytes = new TextEncoder().encode(value).length
  const valid = bytes > 0 && bytes <= 512

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (preview || !onSubmit || !valid || busy.current) return
    busy.current = true
    setPending(true)
    setError('')
    try {
      await onSubmit(value)
      setProof('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence submission failed.')
    } finally {
      busy.current = false
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 border-t border-slate-100 pt-3 space-y-3">
      <div>
        <h5 className="font-semibold text-sm text-slate-900">Submit evidence</h5>
        <p className="mt-1 text-xs text-slate-500">Provide a GitHub, demo, report or IPFS reference for contributors to review.</p>
      </div>
      <label className="block text-xs font-medium text-slate-700">
        Evidence reference
        <textarea rows={3} value={proof} disabled={pending} onChange={event => { setProof(event.target.value); setError('') }}
          placeholder="https://github.com/... or ipfs://..."
          className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm resize-y disabled:opacity-60" />
      </label>
      <p className={`text-xs text-right ${bytes > 512 ? 'text-red-700' : 'text-slate-500'}`}>{bytes}/512 UTF-8 bytes</p>
      {bytes > 512 && <p role="alert" className="text-xs text-red-700">Evidence exceeds the 512-byte limit.</p>}
      <p className="text-xs text-slate-500">The reference will be public on-chain. Do not include passwords, private files or personal information. Submission opens a three-day vote; it does not release STC.</p>
      {preview && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Preview only. After deployment, only the project creator can submit eligible milestones after successful funding.</p>}
      <button type="submit" disabled={preview || !onSubmit || !valid || pending}
        className="w-full rounded-lg bg-blue-600 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed">
        {pending ? 'Confirming submission…' : preview ? 'Submission unavailable in preview' : 'Submit evidence'}
      </button>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-2 text-xs text-red-700 break-words">{error}</p>}
    </form>
  )
}
