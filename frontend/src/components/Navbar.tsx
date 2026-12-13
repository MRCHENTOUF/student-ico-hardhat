import {
  Rocket,
  Wallet,
  LogOut,
  RefreshCw
} from 'lucide-react'

type NavbarProps = {
  address: string
  loading: boolean
  error: string
  wrongNetwork: boolean
  onConnect: () => void
  onDisconnect: () => void
  onSwitchNetwork: () => void
}

function Navbar({
  address,
  loading,
  error,
  wrongNetwork,
  onConnect,
  onDisconnect,
  onSwitchNetwork
}: NavbarProps) {

  return (
    <header className="bg-white border-b border-slate-200">

      <nav className="max-w-7xl mx-auto px-6 min-h-20 py-4 flex items-center justify-between gap-4 flex-wrap">

        {/* Logo */}

        <div className="flex items-center gap-3">

          <div className="bg-blue-600 p-2.5 rounded-xl">
            <Rocket size={24} className="text-white" />
          </div>

          <span className="text-2xl font-bold text-slate-900">
            Student<span className="text-blue-600">Launch</span>
          </span>

        </div>

        {/* Navigation */}

        <div className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">

          <a href="#home" className="hover:text-blue-600">
            Home
          </a>

          <a href="#projects" className="hover:text-blue-600">
            Explore Projects
          </a>

          <a href="#ico" className="hover:text-blue-600">
            Buy STC
          </a>

          <a href="#dashboard" className="hover:text-blue-600">
            Dashboard
          </a>

        </div>

        {/* Wallet Management */}

        <div className="flex items-center gap-2">

          {wrongNetwork ? (

            <button
              onClick={onSwitchNetwork}
              disabled={loading}
              className="flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white px-4 py-3 rounded-xl font-medium disabled:opacity-60"
            >
              <RefreshCw size={18} />

              {loading
                ? 'Switching...'
                : 'Switch to Sepolia'}

            </button>

          ) : address ? (

            <div className="flex items-center gap-2 bg-blue-600 text-white px-5 py-3 rounded-xl font-medium">

              <Wallet size={19} />

              {address.slice(0, 6)}...{address.slice(-4)}

            </div>

          ) : (

            <button
              onClick={onConnect}
              disabled={loading}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-medium disabled:opacity-70"
            >

              <Wallet size={19} />

              {loading ? 'Connecting...' : 'Connect Wallet'}

            </button>

          )}

          {(address || wrongNetwork) && (

            <button
              onClick={onDisconnect}
              title="Disconnect Wallet"
              aria-label="Disconnect Wallet"
              className="bg-red-50 hover:bg-red-100 text-red-600 p-3 rounded-xl transition"
            >

              <LogOut size={20} />

            </button>

          )}

        </div>

      </nav>

      {error && (

        <p className="text-center text-red-600 text-sm pb-3">
          {error}
        </p>

      )}

    </header>
  )
}

export default Navbar