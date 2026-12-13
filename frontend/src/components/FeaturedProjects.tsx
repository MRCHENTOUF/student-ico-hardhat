import { BrainCircuit, Leaf, Bot, ArrowRight } from 'lucide-react'

const projects = [
  {
    id: 1,
    title: 'AI Medical Assistant',
    category: 'Artificial Intelligence',
    description: 'An intelligent assistant designed to support medical professionals.',
    goal: 10000,
    funded: 6500,
    icon: BrainCircuit,
    color: 'bg-blue-100 text-blue-600',
  },
  {
    id: 2,
    title: 'Smart Agriculture',
    category: 'Green Technology',
    description: 'AI-powered plant disease detection for sustainable agriculture.',
    goal: 8000,
    funded: 3600,
    icon: Leaf,
    color: 'bg-green-100 text-green-600',
  },
  {
    id: 3,
    title: 'Smart Campus Robot',
    category: 'Robotics',
    description: 'An autonomous robot designed to assist students on campus.',
    goal: 15000,
    funded: 12300,
    icon: Bot,
    color: 'bg-purple-100 text-purple-600',
  },
]

function FeaturedProjects() {
  return (
    <section id="projects" className="bg-white py-20">

      <div className="max-w-7xl mx-auto px-6">

        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">

          <div>
            <p className="text-blue-600 font-semibold mb-2">
              DISCOVER INNOVATION
            </p>

            <h2 className="text-4xl font-bold text-slate-900">
              Featured Projects
            </h2>

            <p className="text-slate-500 mt-3">
              Explore ideas from the next generation of innovators.
            </p>
          </div>

          <span className="bg-slate-100 text-slate-600 px-4 py-2 rounded-full text-sm">
            Demo projects
          </span>

        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">

          {projects.map((project) => {

            const Icon = project.icon
            const progress = (project.funded / project.goal) * 100

            return (
              <article
                key={project.id}
                className="border border-slate-200 rounded-3xl p-6 hover:shadow-xl transition"
              >

                <div className={`${project.color} w-16 h-16 rounded-2xl flex items-center justify-center`}>
                  <Icon size={30} />
                </div>

                <p className="text-sm text-blue-600 font-medium mt-5">
                  {project.category}
                </p>

                <h3 className="text-xl font-bold text-slate-900 mt-2">
                  {project.title}
                </h3>

                <p className="text-slate-500 text-sm leading-relaxed mt-3 min-h-16">
                  {project.description}
                </p>

                <div className="mt-6">

                  <div className="flex justify-between text-sm mb-2">
                    <span className="font-semibold text-slate-900">
                      {project.funded.toLocaleString()} STC
                    </span>

                    <span className="text-slate-500">
                      {Math.round(progress)}%
                    </span>
                  </div>

                  <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${progress}%` }}
                    />
                  </div>

                  <p className="text-sm text-slate-500 mt-2">
                    Goal: {project.goal.toLocaleString()} STC
                  </p>

                </div>

                <button
                  disabled
                  className="mt-6 w-full bg-slate-100 text-slate-500 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  Funding Coming Soon
                  <ArrowRight size={18} />
                </button>

              </article>
            )
          })}

        </div>

      </div>

    </section>
  )
}

export default FeaturedProjects