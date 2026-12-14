import { Contract, getAddress, formatUnits, parseUnits, ZeroAddress } from 'ethers'
import type { BrowserProvider, ContractTransactionResponse } from 'ethers'

// Keep V1 and V2 separate. Address from the successful V2 Sepolia Ignition deployment.
export const CROWDFUNDING_V2_ADDRESS: string = '0xc7d68eeac8151d8f0244f3cd6fe1ae1669053fe3'
const TOKEN_ADDRESS = '0x96ef62b795723875aed94af55326572baffc7784'
const SEPOLIA_CHAIN_ID = 11155111n

// ABI derived from StudentCrowdfundingV2.sol (Step 8.7).
const PROJECT = '(uint256 id,address creator,string title,string description,uint256 goal,uint256 raised,uint256 deadline,uint256 released,uint256 refunded)'
const MILESTONE = '(uint256 id,string title,uint256 shareBps,uint8 status,string proofURI,uint256 submittedAt)'
const SESSION = '(uint256 startsAt,uint256 endsAt,uint256 eligibleWeight,uint256 yesWeight,uint256 noWeight,bool finalized)'

export const CROWDFUNDING_V2_ABI = [
  'function token() view returns (address)',
  'function getProjectCount() view returns (uint256)',
  `function getProject(uint256 projectId) view returns (${PROJECT})`,
  `function getMilestone(uint256 projectId,uint256 milestoneId) view returns (${MILESTONE})`,
  `function getMilestones(uint256 projectId) view returns (${MILESTONE}[])`,
  'function getMilestoneCount(uint256 projectId) view returns (uint256)',
  `function getVotingSession(uint256 projectId,uint256 milestoneId) view returns (${SESSION})`,
  'function getSubmissionDeadline(uint256 projectId,uint256 milestoneId) view returns (uint256)',
  'function hasVoted(uint256 projectId,uint256 milestoneId,address voter) view returns (bool)',
  'function isProjectCancelled(uint256 projectId) view returns (bool)',
  'function getContribution(uint256 projectId,address contributor) view returns (uint256)',
  'function getRefundableAmount(uint256 projectId,address contributor) view returns (uint256)',
  'function getRemainingFunds(uint256 projectId) view returns (uint256)',
  'function createProject(string title,string description,uint256 goal,uint256 durationSeconds,(string title,uint256 shareBps)[] plan) returns (uint256 projectId)',
  'function fundProject(uint256 projectId,uint256 amount)',
  'function submitMilestone(uint256 projectId,uint256 milestoneId,string proofURI)',
  'function castVote(uint256 projectId,uint256 milestoneId,bool support)',
  'function finalizeVote(uint256 projectId,uint256 milestoneId)',
  'function releaseMilestone(uint256 projectId,uint256 milestoneId)',
  'function cancelExpiredMilestone(uint256 projectId,uint256 milestoneId)',
  'function refund(uint256 projectId)',
]

const TOKEN_ABI = [
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner,address spender) view returns (uint256)',
  'function approve(address spender,uint256 amount) returns (bool)',
]

export const MILESTONE_STATUS = ['Pending', 'Submitted', 'Approved', 'Rejected', 'Released'] as const
export type MilestoneStatus = typeof MILESTONE_STATUS[number]

// All STC amounts remain bigint in base units, avoiding floating-point rounding.
export type V2Project = {
  id: bigint
  creator: string
  title: string
  description: string
  goal: bigint
  raised: bigint
  deadline: bigint
  released: bigint
  refunded: bigint
  cancelled: boolean
  remaining: bigint
}
export type VotingSession = {
  startsAt: bigint
  endsAt: bigint
  eligibleWeight: bigint
  yesWeight: bigint
  noWeight: bigint
  finalized: boolean
}
export type V2Milestone = {
  id: bigint
  title: string
  shareBps: bigint
  status: MilestoneStatus
  proofURI: string
  submittedAt: bigint
  submissionDeadline: bigint
  voting: VotingSession
  hasVoted: boolean
}
export type MilestoneInput = { title: string; shareBps: number }
export type V2ProjectDetails = {
  project: V2Project
  milestones: V2Milestone[]
  contribution: bigint
  refundable: bigint
  chainTime: bigint
  canRefund: boolean
}

export function formatSTC(amount: bigint): string {
  return formatUnits(amount, 18)
}

export function isV2Configured(): boolean {
  return CROWDFUNDING_V2_ADDRESS.trim() !== ''
}

function v2Address(): string {
  if (!isV2Configured()) throw new Error('Crowdfunding V2 is not deployed/configured yet.')
  const address = getAddress(CROWDFUNDING_V2_ADDRESS)
  if (address === ZeroAddress) throw new Error('Invalid V2 contract address.')
  return address
}

function checkId(id: bigint) {
  if (id <= 0n) throw new Error('Invalid project or milestone ID.')
}

async function checkNetwork(provider: BrowserProvider) {
  const chain = await provider.send('eth_chainId', [])
  if (BigInt(chain) !== SEPOLIA_CHAIN_ID) throw new Error('Please switch to Sepolia network.')
}

async function checkWallet(provider: BrowserProvider, expectedAddress: string) {
  await checkNetwork(provider)
  const accounts: string[] = await provider.send('eth_accounts', [])
  if (!accounts[0] || accounts[0].toLowerCase() !== getAddress(expectedAddress).toLowerCase()) {
    throw new Error('Wallet changed. Please reconnect.')
  }
}

async function readContract(provider: BrowserProvider) {
  const address = v2Address()
  await checkNetwork(provider)
  if (await provider.getCode(address) === '0x') throw new Error('V2 contract not found on Sepolia.')
  const contract = new Contract(address, CROWDFUNDING_V2_ABI, provider)
  if ((await contract.token()).toLowerCase() !== TOKEN_ADDRESS.toLowerCase()) {
    throw new Error('V2 contract uses an unexpected token.')
  }
  return contract
}

async function latestBlock(provider: BrowserProvider) {
  const block = await provider.getBlock('latest')
  if (!block) throw new Error('Unable to read blockchain time.')
  return block
}

async function readProject(contract: Contract, id: bigint, blockTag: number): Promise<V2Project> {
  checkId(id)
  const [p, cancelled, remaining] = await Promise.all([
    contract.getProject(id, { blockTag }),
    contract.isProjectCancelled(id, { blockTag }),
    contract.getRemainingFunds(id, { blockTag }),
  ])
  return {
    id: p.id, creator: p.creator, title: p.title, description: p.description,
    goal: p.goal, raised: p.raised, deadline: p.deadline, released: p.released,
    refunded: p.refunded, cancelled, remaining,
  }
}

// Page through projects, newest first. All reads in a page use the same block.
export async function getV2Projects(provider: BrowserProvider, offset = 0n, limit = 10) {
  if (offset < 0n || !Number.isSafeInteger(limit) || limit < 1 || limit > 20) {
    throw new Error('Invalid project page.')
  }
  const contract = await readContract(provider)
  const block = await latestBlock(provider)
  const count: bigint = await contract.getProjectCount({ blockTag: block.number })
  const projects: V2Project[] = []
  for (let i = 0n; i < BigInt(limit) && count > offset + i; i++) {
    projects.push(await readProject(contract, count - offset - i, block.number))
  }
  return { projects, count, chainTime: BigInt(block.timestamp) }
}

export async function getV2ProjectDetails(
  provider: BrowserProvider, projectId: bigint, account: string,
): Promise<V2ProjectDetails> {
  checkId(projectId)
  const voter = getAddress(account)
  const contract = await readContract(provider)
  const block = await latestBlock(provider)
  const opts = { blockTag: block.number }
  const [project, rawMilestones, contribution, refundable] = await Promise.all([
    readProject(contract, projectId, block.number),
    contract.getMilestones(projectId, opts),
    contract.getContribution(projectId, voter, opts),
    contract.getRefundableAmount(projectId, voter, opts),
  ])
  const milestones: V2Milestone[] = []
  for (const m of rawMilestones) {
    const [v, submissionDeadline, hasVoted] = await Promise.all([
      contract.getVotingSession(projectId, m.id, opts),
      contract.getSubmissionDeadline(projectId, m.id, opts),
      contract.hasVoted(projectId, m.id, voter, opts),
    ])
    const status = MILESTONE_STATUS[Number(m.status)]
    if (!status) throw new Error('Unknown milestone status.')
    milestones.push({
      id: m.id, title: m.title, shareBps: m.shareBps, status,
      proofURI: m.proofURI, submittedAt: m.submittedAt, submissionDeadline, hasVoted,
      voting: { startsAt: v.startsAt, endsAt: v.endsAt, eligibleWeight: v.eligibleWeight,
        yesWeight: v.yesWeight, noWeight: v.noWeight, finalized: v.finalized },
    })
  }
  const chainTime = BigInt(block.timestamp)
  // A valid cancellation refund can round down to zero base units.
  const canRefund = chainTime >= project.deadline && contribution > 0n
    && (project.cancelled || project.raised < project.goal)
  return { project, milestones, contribution, refundable, chainTime, canRefund }
}

// Public helper for the upcoming Milestone Builder.
export function validateMilestonePlan(plan: MilestoneInput[]) {
  if (plan.length < 1 || plan.length > 20) throw new Error('Add between 1 and 20 milestones.')
  let total = 0
  for (const m of plan) {
    if (!m.title.trim()) throw new Error('Each milestone needs a title.')
    if (!Number.isSafeInteger(m.shareBps) || m.shareBps < 1 || m.shareBps > 10000) {
      throw new Error('Invalid milestone percentage.')
    }
    total += m.shareBps
  }
  if (total !== 10000) throw new Error('Milestone shares must total 100%.')
}

async function confirmed(tx: ContractTransactionResponse): Promise<string> {
  const receipt = await tx.wait()
  if (!receipt || receipt.status !== 1) throw new Error('Transaction failed.')
  return receipt.hash
}

async function writeContract(provider: BrowserProvider, account: string) {
  await readContract(provider)
  await checkWallet(provider, account)
  const signer = await provider.getSigner(account)
  return new Contract(v2Address(), CROWDFUNDING_V2_ABI, signer)
}

export async function createV2Project(
  provider: BrowserProvider, account: string, title: string, description: string,
  goal: string, durationDays: number, plan: MilestoneInput[],
): Promise<string> {
  if (!title.trim() || !description.trim()) throw new Error('Please complete all project fields.')
  const amount = parseUnits(goal.trim(), 18)
  if (amount <= 0n) throw new Error('Invalid funding goal.')
  if (!Number.isSafeInteger(durationDays) || durationDays < 1 || durationDays > 365) {
    throw new Error('Funding duration must be between 1 and 365 days.')
  }
  validateMilestonePlan(plan)
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.createProject(title.trim(), description.trim(), amount,
    BigInt(durationDays) * 86400n, plan.map(m => [m.title.trim(), BigInt(m.shareBps)])))
}

export async function fundV2Project(
  provider: BrowserProvider, account: string, projectId: bigint, amount: string,
): Promise<string> {
  checkId(projectId)
  const value = parseUnits(amount.trim(), 18)
  if (value <= 0n) throw new Error('Invalid funding amount.')
  const contract = await writeContract(provider, account)
  const signer = await provider.getSigner(account)
  const token = new Contract(TOKEN_ADDRESS, TOKEN_ABI, signer)
  const project = await contract.getProject(projectId)
  if (BigInt((await latestBlock(provider)).timestamp) >= project.deadline) {
    throw new Error('Funding period ended.')
  }
  if (await token.balanceOf(account) < value) throw new Error('Insufficient STC balance.')
  if (await token.allowance(account, v2Address()) !== value) {
    await checkWallet(provider, account)
    await confirmed(await token.approve(v2Address(), value))
  }
  // Re-check after the first transaction, before spending approved tokens.
  await checkWallet(provider, account)
  if (BigInt((await latestBlock(provider)).timestamp) >= project.deadline) {
    throw new Error('Funding ended. Token approval may remain active.')
  }
  await checkWallet(provider, account)
  return confirmed(await contract.fundProject(projectId, value))
}

export async function submitV2Milestone(
  provider: BrowserProvider, account: string, projectId: bigint, milestoneId: bigint, proofURI: string,
): Promise<string> {
  checkId(projectId); checkId(milestoneId)
  const proof = proofURI.trim()
  const bytes = new TextEncoder().encode(proof).length
  if (bytes < 1 || bytes > 512) throw new Error('Proof reference must contain 1–512 UTF-8 bytes.')
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.submitMilestone(projectId, milestoneId, proof))
}

export async function castV2Vote(
  provider: BrowserProvider, account: string, projectId: bigint, milestoneId: bigint, support: boolean,
): Promise<string> {
  checkId(projectId); checkId(milestoneId)
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.castVote(projectId, milestoneId, support))
}

export async function finalizeV2Vote(provider: BrowserProvider, account: string, projectId: bigint, milestoneId: bigint) {
  checkId(projectId); checkId(milestoneId)
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.finalizeVote(projectId, milestoneId))
}

export async function releaseV2Milestone(provider: BrowserProvider, account: string, projectId: bigint, milestoneId: bigint) {
  checkId(projectId); checkId(milestoneId)
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.releaseMilestone(projectId, milestoneId))
}

export async function cancelV2ExpiredMilestone(provider: BrowserProvider, account: string, projectId: bigint, milestoneId: bigint) {
  checkId(projectId); checkId(milestoneId)
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.cancelExpiredMilestone(projectId, milestoneId))
}

export async function refundV2Project(provider: BrowserProvider, account: string, projectId: bigint) {
  checkId(projectId)
  const contract = await writeContract(provider, account)
  await checkWallet(provider, account)
  return confirmed(await contract.refund(projectId))
}


// Read the connected account's activity at one block. No write calls are made.
// For a large public deployment, replace this prototype scan with an event indexer.
export type V2ActivityRow = {
  project: V2Project
  contribution: bigint
  refundable: bigint
  releasable: bigint
  canRefund: boolean
}

export async function getV2Activity(provider: BrowserProvider, account: string) {
  const owner = getAddress(account)
  const contract = await readContract(provider)
  const block = await latestBlock(provider)
  const opts = { blockTag: block.number }
  const chainTime = BigInt(block.timestamp)
  const count: bigint = await contract.getProjectCount(opts)
  const rows: V2ActivityRow[] = []
  for (let id = count; id > 0n; id--) {
    const [project, contribution] = await Promise.all([
      readProject(contract, id, block.number),
      contract.getContribution(id, owner, opts) as Promise<bigint>,
    ])
    const isCreator = project.creator.toLowerCase() === owner.toLowerCase()
    if (!isCreator && contribution === 0n) continue
    const canRefund = chainTime >= project.deadline && contribution > 0n
      && (project.cancelled || project.raised < project.goal)
    const refundable: bigint = canRefund ? await contract.getRefundableAmount(id, owner, opts) : 0n
    let releasable = 0n
    if (isCreator && chainTime >= project.deadline && project.raised >= project.goal
        && !project.cancelled && project.refunded === 0n && project.remaining > 0n) {
      const milestones = await contract.getMilestones(id, opts)
      let cumulativeBps = 0n
      for (const milestone of milestones) {
        cumulativeBps += BigInt(milestone.shareBps)
        const status = MILESTONE_STATUS[Number(milestone.status)]
        if (status === 'Released') continue
        if (status === 'Approved') {
          // Same cumulative integer rounding as releaseMilestone in Solidity.
          const cumulative = project.raised * cumulativeBps / 10000n
          releasable = cumulative > project.released ? cumulative - project.released : 0n
        }
        break
      }
    }
    rows.push({ project, contribution, refundable, releasable, canRefund })
  }
  await checkWallet(provider, account)
  return { rows, chainTime }
}
