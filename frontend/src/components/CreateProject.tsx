import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  Rocket,
  PlusCircle,
  LoaderCircle,
  CheckCircle,
  ExternalLink
} from 'lucide-react'

type CreateProjectProps = {
  address: string
  onCreate: (
    title: string,
    description: string,
    goal: string,
    duration: number
  ) => Promise<string>
}

function CreateProject({
  address,
  onCreate
}: CreateProjectProps) {

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [goal, setGoal] = useState('100')
  const [duration, setDuration] = useState(30)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [txHash, setTxHash] = useState('')

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {

    e.preventDefault()

    if (!address || loading) return

    setLoading(true)
    setError('')
    setTxHash('')

    try {

      const hash = await onCreate(
        title,
        description,
        goal,
        duration
      )

      setTxHash(hash)

      setTitle('')
      setDescription('')
      setGoal('100')
      setDuration(30)

    } catch (err) {

      setError(
        err instanceof Error
          ? err.message
          : 'Project creation failed.'
      )

    } finally {

      setLoading(false)

    }
  }

  return (

    <section id="create-project" className="bg-white py-20">

      <div className="max-w-7xl mx-auto px-6">

        <div className="text-center mb-12">

          <p className="text-blue-600 font-semibold">
            LAUNCH YOUR IDEA
          </p>

          <h2 className="text-4xl font-bold text-slate-900 mt-3">
            Create Your Project
          </h2>

          <p className="text-slate-500 mt-4">
            Turn your innovative idea into a funded project.
          </p>

        </div>

        <form
          onSubmit={handleSubmit}
          className="max-w-2xl mx-auto border border-slate-200 rounded-3xl shadow-lg p-8"
        >

          <div className="flex items-center gap-3 mb-8">

            <div className="bg-blue-100 text-blue-600 p-3 rounded-xl">
              <Rocket size={28} />
            </div>

            <div>
              <h3 className="text-xl font-bold text-slate-900">
                Project Information
              </h3>

              <p className="text-sm text-slate-500">
                Register your idea on Ethereum Sepolia.
              </p>
            </div>

          </div>

          <fieldset
            disabled={loading}
            className="space-y-6 disabled:opacity-70"
          >

            {/* Project Title */}

            <div>

              <label htmlFor="project-title" className="font-medium text-slate-700">
                Project Name
              </label>

              <input
                id="project-title"
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Example: AI Study Assistant"
                required
                maxLength={100}
                className="mt-2 w-full border border-slate-200 rounded-xl p-4 outline-none focus:border-blue-500"
              />

            </div>

            {/* Description */}

            <div>

              <label htmlFor="project-description" className="font-medium text-slate-700">
                Project Description
              </label>

              <textarea
                id="project-description"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder="Describe your project and its objectives..."
                required
                rows={5}
                maxLength={1000}
                className="mt-2 w-full border border-slate-200 rounded-xl p-4 outline-none focus:border-blue-500"
              />

            </div>

            <div className="grid md:grid-cols-2 gap-6">

              {/* Funding Goal */}

              <div>

                <label htmlFor="project-goal" className="font-medium text-slate-700">
                  Funding Goal (STC)
                </label>

                <input
                  id="project-goal"
                  type="number"
                  min="1"
                  step="1"
                  value={goal}
                  onChange={e => setGoal(e.target.value)}
                  required
                  className="mt-2 w-full border border-slate-200 rounded-xl p-4 outline-none focus:border-blue-500"
                />

              </div>

              {/* Duration */}

              <div>

                <label htmlFor="project-duration" className="font-medium text-slate-700">
                  Duration (Days)
                </label>

                <input
                  id="project-duration"
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={duration}
                  onChange={e => setDuration(Number(e.target.value))}
                  required
                  className="mt-2 w-full border border-slate-200 rounded-xl p-4 outline-none focus:border-blue-500"
                />

              </div>

            </div>

          </fieldset>

          {/* Funding Rules */}

          <div className="mt-6 bg-blue-50 rounded-xl p-4 text-sm text-blue-700">

            <p className="font-semibold mb-2">
              All-or-Nothing Funding
            </p>

            <p>
              Funds can be claimed after the deadline if
              the funding goal is reached. Otherwise,
              contributors can request a refund.
            </p>

          </div>

          {/* Submit Button */}

          <button
            type="submit"
            disabled={!address || loading}
            className="mt-6 w-full flex items-center justify-center gap-3 bg-blue-600 hover:bg-blue-700 text-white py-4 rounded-xl font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
          >

            {loading ? (

              <>
                <LoaderCircle className="animate-spin" size={20} />
                Creating Project...
              </>

            ) : (

              <>
                <PlusCircle size={20} />

                {address
                  ? 'Launch Project'
                  : 'Connect Wallet First'}

              </>

            )}

          </button>

          {/* Success Message */}

          {txHash && (

            <div role="status" className="mt-6 bg-green-50 border border-green-200 rounded-xl p-4">

              <div className="flex items-center gap-2 text-green-700 font-semibold">

                <CheckCircle size={20} />

                Project Created Successfully!

              </div>

              <p className="text-sm text-green-600 mt-2">
                Your project is registered on the blockchain.
              </p>

              <a
                href={`https://sepolia.etherscan.io/tx/${txHash}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm font-semibold text-green-700 mt-3"
              >

                View on Etherscan

                <ExternalLink size={15} />

              </a>

            </div>

          )}

          {/* Error Message */}

          {error && (

            <div role="alert" className="mt-6 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-600 break-words">

              {error}

            </div>

          )}

          <p className="text-center text-xs text-slate-500 mt-5">
            Sepolia testnet only. Project information is public.
            Creating a project requires gas fees.
          </p>

        </form>

      </div>

    </section>

  )
}

export default CreateProject