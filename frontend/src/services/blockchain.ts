import {
  BrowserProvider,
  Contract,
  formatEther,
  formatUnits
} from 'ethers'

const TOKEN_ADDRESS = 
  "0x96ef62B795723875Aed94Af55326572BAFfC7784";

const ICO_ADDRESS =
  '0x8Dca5DA6E3EF7f11a05FF4b5E720280a5c52d486'

const TOKEN_ABI = [
  "function balanceOf(address account) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)"
]

const ICO_ABI = [
  "function tokenPrice() view returns (uint256)",
  "function tokensSold() view returns (uint256)",
  "function buyTokens(uint256 _amount) payable"
]

// Read wallet balances
export async function getWalletBalances(
  provider: BrowserProvider,
  address: string
) {

  const network = await provider.getNetwork()

  if (network.chainId !== 11155111n) {
    throw new Error('Please switch to Sepolia network.')
  }

  const tokenContract = new Contract(
    TOKEN_ADDRESS,
    TOKEN_ABI,
    provider
  )

  const ethBalance = await provider.getBalance(address)

  const stcBalance = await tokenContract.balanceOf(address)

  return {
    ethBalance: formatEther(ethBalance),
    stcBalance: formatUnits(stcBalance, 18)
  }
}

// Read ICO statistics
export async function getICOStats(
  provider: BrowserProvider
) {

  const network = await provider.getNetwork()

  if (network.chainId !== 11155111n) {
    throw new Error('Please switch to Sepolia network.')
  }

  const tokenContract = new Contract(
    TOKEN_ADDRESS,
    TOKEN_ABI,
    provider
  )

  const icoContract = new Contract(
    ICO_ADDRESS,
    ICO_ABI,
    provider
  )

  const totalSupply = await tokenContract.totalSupply()

  const tokensSold = await icoContract.tokensSold()

  const tokenPrice = await icoContract.tokenPrice()

  const availableTokens =
    await tokenContract.balanceOf(ICO_ADDRESS)

  return {
    totalSupply: formatUnits(totalSupply, 18),
    tokensSold: tokensSold.toString(),
    tokenPrice: formatEther(tokenPrice),
    availableTokens: formatUnits(availableTokens, 18)
  }
}
//function TO buy STC
export async function buySTC(
  provider: BrowserProvider,
  amount: number,
  expectedAddress: string
) {
  const network = await provider.getNetwork()

  if (network.chainId !== 11155111n) {
    throw new Error("Please switch to Sepolia.")
  }

  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("Invalid token amount.")
  }

  const signer = await provider.getSigner()
  const address = await signer.getAddress()

  if (address.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new Error("Wallet changed. Please reconnect.")
  }

  const ico = new Contract(ICO_ADDRESS, ICO_ABI, signer)
  const token = new Contract(TOKEN_ADDRESS, TOKEN_ABI, provider)

  const price = await ico.tokenPrice()
  const quantity = BigInt(amount)
  const cost = price * quantity

  const available = await token.balanceOf(ICO_ADDRESS)

  if (available < quantity * 10n ** 18n) {
    throw new Error("Not enough STC available.")
  }

  const balance = await provider.getBalance(address)

  if (balance < cost) {
    throw new Error("Insufficient ETH balance.")
  }

  const gas = await ico.buyTokens.estimateGas(quantity, {
    value: cost
  })

  const fees = await provider.getFeeData()
  const gasPrice = fees.maxFeePerGas ?? fees.gasPrice

  if (gasPrice === null || balance < cost + gas * gasPrice) {
    throw new Error("Insufficient ETH for purchase and gas.")
  }

  const tx = await ico.buyTokens(quantity, {
    value: cost
  })

  const receipt = await tx.wait()

  if (!receipt || receipt.status !== 1) {
    throw new Error("Transaction failed.")
  }

  return receipt.hash
}
//History transuctions
const DEPLOYMENT_BLOCK = 12324287

export type PurchaseTransaction = {
  hash: string
  date: string
  amount: string
  cost: string
  status: string
}

export async function getTransactionHistory(
  provider: BrowserProvider,
  address: string
): Promise<PurchaseTransaction[]> {

  const network = await provider.getNetwork()

  if (network.chainId !== 11155111n) {
    throw new Error("Please switch to Sepolia.")
  }

  const token = new Contract(
    TOKEN_ADDRESS,
    TOKEN_ABI,
    provider
  )

  const ico = new Contract(
    ICO_ADDRESS,
    ICO_ABI,
    provider
  )

  const filter = token.filters.Transfer(
    ICO_ADDRESS,
    address
  )

  const latestBlock = await provider.getBlockNumber()

  const history: PurchaseTransaction[] = []

  const CHUNK_SIZE = 1000

  for (
    let start = DEPLOYMENT_BLOCK;
    start <= latestBlock;
    start += CHUNK_SIZE
  ) {

    const end = Math.min(
      start + CHUNK_SIZE - 1,
      latestBlock
    )

    const events = await token.queryFilter(
      filter,
      start,
      end
    )

    for (const event of events) {

      if (!('args' in event)) continue

      const tx = await provider.getTransaction(
        event.transactionHash
      )

      if (!tx) continue

      if (
        tx.to?.toLowerCase() !== ICO_ADDRESS.toLowerCase() ||
        tx.from.toLowerCase() !== address.toLowerCase()
      ) continue

      const decoded = ico.interface.parseTransaction({
        data: tx.data,
        value: tx.value
      })

      if (decoded?.name !== 'buyTokens') continue

      const block = await provider.getBlock(event.blockNumber)

      if (!block) continue

      history.push({

        hash: event.transactionHash,

        date: new Date(
          block.timestamp * 1000
        ).toISOString(),

        amount: formatUnits(event.args[2], 18),

        cost: formatEther(tx.value),

        status: 'Success'

      })
    }
  }

  return history.reverse()
}