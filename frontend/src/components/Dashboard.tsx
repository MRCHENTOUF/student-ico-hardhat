import {
  Wallet,
  Coins,
  Network,
  LayoutDashboard
} from 'lucide-react'

type DashboardProps = {
  address: string
  ethBalance: string | null
  stcBalance: string | null
}

function Dashboard({
  address,
  ethBalance,
  stcBalance
}: DashboardProps) {

  return (
    <section id="dashboard" className="bg-white py-20">

      <div className="max-w-7xl mx-auto px-6">

        {/* Dashboard Header */}

        <div className="flex items-center gap-3 mb-3">

          <LayoutDashboard
            size={30}
            className="text-blue-600"
          />

          <h2 className="text-4xl font-bold text-slate-900">
            My Dashboard
          </h2>

        </div>

        <p className="text-slate-500 mb-10">
          Manage your wallet and track your digital assets.
        </p>

        {/* Wallet Information */}

        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 mb-6">

          <div className="flex items-center gap-3">

            <Wallet className="text-blue-600" />

            <div>
              <p className="text-sm text-slate-500">
                Wallet Address
              </p>

              <p className="font-semibold break-all">
                {address || 'Wallet not connected'}
              </p>
            </div>

          </div>

        </div>

        {/* Balance Cards */}

        <div className="grid md:grid-cols-3 gap-6">

          {/* ETH Balance */}

          <div className="border border-slate-200 rounded-2xl p-6">

            <div className="bg-blue-100 text-blue-600 w-12 h-12 rounded-xl flex items-center justify-center">
              <Wallet size={25} />
            </div>

            <p className="text-slate-500 mt-5">
              ETH Balance
            </p>

            <h3 className="text-3xl font-bold mt-2 break-all">
              {ethBalance ?? '—'} ETH
            </h3>

            <p className="text-sm text-slate-400 mt-2">
              Sepolia Ethereum
            </p>

          </div>

          {/* STC Balance */}

          <div className="border border-slate-200 rounded-2xl p-6">

            <div className="bg-indigo-100 text-indigo-600 w-12 h-12 rounded-xl flex items-center justify-center">
              <Coins size={25} />
            </div>

            <p className="text-slate-500 mt-5">
              STC Balance
            </p>

            <h3 className="text-3xl font-bold mt-2 break-all">
              {stcBalance ?? '—'} STC
            </h3>

            <p className="text-sm text-slate-400 mt-2">
              StudentCoin Token
            </p>

          </div>

          {/* Blockchain Network */}

          <div className="border border-slate-200 rounded-2xl p-6">

            <div className="bg-green-100 text-green-600 w-12 h-12 rounded-xl flex items-center justify-center">
              <Network size={25} />
            </div>

            <p className="text-slate-500 mt-5">
              Target Network
            </p>

            <h3 className="text-3xl font-bold mt-2">
              Sepolia
            </h3>

            <p className="text-sm text-slate-400 mt-2">
              Ethereum Testnet
            </p>

          </div>

        </div>

      </div>

    </section>
  )
}

export default Dashboard