import {
  ArrowRight,
  ShieldCheck,
  GraduationCap,
  Coins,
  Rocket
} from 'lucide-react'

type HeroProps = {
  stats: {
    totalSupply: string
    tokensSold: string
    tokenPrice: string
    availableTokens: string
  } | null
}

function Hero({ stats }: HeroProps) {
  return (
    <section className="bg-linear-to-br from-blue-50 via-white to-indigo-50">

      <div className="max-w-7xl mx-auto px-6 py-24 grid lg:grid-cols-2 gap-16 items-center">

        {/* Left Section */}

        <div>

          <div className="inline-flex items-center gap-2 bg-blue-100 text-blue-700 px-4 py-2 rounded-full text-sm font-medium mb-6">
            <Rocket size={16} />
            The Future of Student Innovation
          </div>

          <h1 className="text-5xl lg:text-6xl font-bold text-slate-900 leading-tight">
            Great ideas deserve
            <span className="text-blue-600">
              {' '}great opportunities.
            </span>
          </h1>

          <p className="mt-6 text-lg text-slate-600 leading-relaxed max-w-xl">
            Discover, support and launch student projects
            through blockchain-powered crowdfunding
            and artificial intelligence.
          </p>

          <div className="mt-8 flex flex-wrap gap-4">

            <a
              href="#projects"
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-4 rounded-xl font-semibold transition"
            >
              Explore Projects
              <ArrowRight size={20} />
            </a>

            <a
              href="#ico"
              className="flex items-center gap-2 bg-white border border-slate-200 hover:border-blue-600 text-slate-700 px-6 py-4 rounded-xl font-semibold transition"
            >
              <Coins size={20} />
              Buy STC
            </a>

          </div>

          <div className="mt-8 flex items-center gap-2 text-sm text-slate-500">
            <ShieldCheck size={18} className="text-green-600" />
            Built on Ethereum Sepolia Testnet
          </div>

        </div>

        {/* Right Section */}

        <div className="bg-white rounded-3xl p-8 shadow-xl border border-slate-100">

          <div className="flex items-center gap-4 mb-8">

            <div className="bg-blue-100 text-blue-600 p-4 rounded-2xl">
              <GraduationCap size={32} />
            </div>

            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                StudentCoin
              </h2>

              <p className="text-slate-500">
                STC · ERC-20 Token
              </p>
            </div>

          </div>

          {/* Total Supply and Initial Allocation */}

          <div className="grid grid-cols-2 gap-4">

            <div className="bg-slate-50 p-5 rounded-2xl">

              <p className="text-sm text-slate-500">
                Total Supply
              </p>

              <h3 className="text-2xl font-bold mt-2">
                {stats
                  ? Number(stats.totalSupply).toLocaleString('en-US')
                  : '—'}
              </h3>

              <p className="text-blue-600 text-sm">
                STC
              </p>

            </div>

            <div className="bg-slate-50 p-5 rounded-2xl">

              <p className="text-sm text-slate-500">
                Initial ICO Allocation
              </p>

              <h3 className="text-2xl font-bold mt-2">
                500,000
              </h3>

              <p className="text-blue-600 text-sm">
                STC
              </p>

            </div>

          </div>

          {/* Tokens Sold and Available Tokens */}

          <div className="grid grid-cols-2 gap-4 mt-4">

            <div className="bg-green-50 p-5 rounded-2xl">

              <p className="text-sm text-slate-500">
                Tokens Sold
              </p>

              <h3 className="text-2xl font-bold text-green-600 mt-2">
                {stats
                  ? Number(stats.tokensSold).toLocaleString('en-US')
                  : '—'}
              </h3>

              <p className="text-sm text-slate-500">
                STC
              </p>

            </div>

            <div className="bg-indigo-50 p-5 rounded-2xl">

              <p className="text-sm text-slate-500">
                Available Tokens
              </p>

              <h3 className="text-2xl font-bold text-indigo-600 mt-2">
                {stats
                  ? Number(stats.availableTokens).toLocaleString('en-US')
                  : '—'}
              </h3>

              <p className="text-sm text-slate-500">
                STC
              </p>

            </div>

          </div>

          {/* Token Price */}

          <div className="mt-6 bg-blue-50 rounded-2xl p-6">

            <p className="text-blue-600 text-sm font-medium">
              Token Price
            </p>

            <h3 className="text-3xl font-bold text-slate-900 mt-2">
              {stats?.tokenPrice ?? '—'} ETH
            </h3>

            <p className="text-slate-500 mt-1">
              Per STC token
            </p>

          </div>

          <p className="mt-4 text-xs text-slate-400">
            {stats
              ? 'Sepolia testnet · On-chain data at last connection'
              : 'Connect your wallet to load blockchain data'}
          </p>

        </div>

      </div>

    </section>
  )
}

export default Hero