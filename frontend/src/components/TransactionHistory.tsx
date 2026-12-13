import { History, ExternalLink, LoaderCircle } from 'lucide-react'

import type { PurchaseTransaction } from '../services/blockchain'

type TransactionHistoryProps = {
  address: string
  transactions: PurchaseTransaction[]
  loading: boolean
  error: string
}

function TransactionHistory({
  address,
  transactions,
  loading,
  error
}: TransactionHistoryProps) {

  return (
    <div className="mt-10 bg-white border border-slate-200 rounded-2xl p-6">

      <div className="flex items-center gap-3 mb-6">

        <div className="bg-blue-100 text-blue-600 p-3 rounded-xl">
          <History size={24} />
        </div>

        <div>
          <h3 className="text-xl font-bold text-slate-900">
            Transaction History
          </h3>

          <p className="text-sm text-slate-500">
            Track your StudentCoin purchases.
          </p>
        </div>

      </div>

      {!address ? (

        <p className="text-center text-slate-500 py-8">
          Connect your wallet to view transactions.
        </p>

      ) : loading ? (

        <div className="flex justify-center items-center gap-3 py-8">

          <LoaderCircle className="animate-spin text-blue-600" />

          Loading blockchain transactions...

        </div>

      ) : error ? (

        <p className="text-center text-red-600 py-8">
          {error}
        </p>

      ) : transactions.length === 0 ? (

        <p className="text-center text-slate-500 py-8">
          No transactions found.
        </p>

      ) : (

        <div className="overflow-x-auto">

          <table className="w-full text-sm text-left">

            <thead className="bg-slate-50 text-slate-500">

              <tr>
                <th className="p-4">Date</th>
                <th className="p-4">Operation</th>
                <th className="p-4">Quantity</th>
                <th className="p-4">Amount</th>
                <th className="p-4">Status</th>
                <th className="p-4">Transaction</th>
              </tr>

            </thead>

            <tbody>

              {transactions.map((tx) => (

                <tr
                  key={tx.hash}
                  className="border-b border-slate-100 hover:bg-slate-50"
                >

                  <td className="p-4">
                    {new Date(tx.date).toLocaleString('en-GB')}
                  </td>

                  <td className="p-4 font-medium">
                    Buy STC
                  </td>

                  <td className="p-4 text-green-600 font-semibold">
                    +{tx.amount} STC
                  </td>

                  <td className="p-4">
                    {tx.cost} ETH
                  </td>

                  <td className="p-4">

                    <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full">
                      {tx.status}
                    </span>

                  </td>

                  <td className="p-4">

                    <a
                      href={`https://sepolia.etherscan.io/tx/${tx.hash}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-blue-600 font-medium"
                    >
                      View
                      <ExternalLink size={14} />
                    </a>

                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      )}

    </div>
  )
}

export default TransactionHistory