import {
  BrowserProvider,
  Contract,
  formatUnits,
  parseUnits
} from 'ethers'

const CROWDFUNDING_ADDRESS =
  '0xCa129204E7C9B318c10F5440c6Ba84E3446B0299'

const TOKEN_ADDRESS =
  '0x96ef62B795723875Aed94Af55326572BAFfC7784'

const TOKEN_ABI = [
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function approve(address spender, uint256 amount) returns (bool)'
]

const CROWDFUNDING_ABI = [
  'function getProjectCount() view returns (uint256)',
  'function getProject(uint256 _projectId) view returns (tuple(uint256 id, address creator, string title, string description, uint256 goal, uint256 raised, uint256 deadline, bool claimed))',
  'function createProject(string _title, string _description, uint256 _goal, uint256 _duration)',
  'function fundProject(uint256 _projectId, uint256 _amount)',
  'function getContribution(uint256 _projectId, address _contributor) view returns (uint256)',
  'function claimFunds(uint256 _projectId)',
  'function refund(uint256 _projectId)'
]

export type StudentProject = {
  id: number
  creator: string
  title: string
  description: string
  goal: string
  raised: string
  deadline: number
  claimed: boolean
}

// Verify Network

async function checkNetwork(provider: BrowserProvider) {
  const network = await provider.getNetwork()

  if (network.chainId !== 11155111n) {
    throw new Error('Please switch to Sepolia network.')
  }
}

function checkProjectId(projectId: number) {
  if (!Number.isSafeInteger(projectId) || projectId <= 0) {
    throw new Error('Invalid project ID.')
  }
}

// Verify the selected wallet without requesting new permissions

async function checkWallet(
  provider: BrowserProvider,
  expectedAddress: string
) {
  await checkNetwork(provider)

  const accounts: string[] = await provider.send('eth_accounts', [])

  if (accounts[0]?.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new Error('Wallet changed. Please reconnect.')
  }
}

// Read All Projects

export async function getProjects(
  provider: BrowserProvider
): Promise<StudentProject[]> {
  await checkNetwork(provider)

  const contract = new Contract(
    CROWDFUNDING_ADDRESS,
    CROWDFUNDING_ABI,
    provider
  )

  const count = await contract.getProjectCount()
  const projects: StudentProject[] = []

  for (let i = 1n; i <= count; i++) {
    const project = await contract.getProject(i)

    projects.push({
      id: Number(project.id),
      creator: project.creator,
      title: project.title,
      description: project.description,
      goal: formatUnits(project.goal, 18),
      raised: formatUnits(project.raised, 18),
      deadline: Number(project.deadline),
      claimed: project.claimed
    })
  }

  return projects.reverse()
}

// Create New Project

export async function createProject(
  provider: BrowserProvider,
  expectedAddress: string,
  title: string,
  description: string,
  goal: string,
  durationDays: number
): Promise<string> {
  await checkNetwork(provider)

  if (!title.trim() || !description.trim()) {
    throw new Error('Please complete all fields.')
  }

  const goalAmount = parseUnits(goal, 18)

  if (goalAmount <= 0n) {
    throw new Error('Invalid funding goal.')
  }

  if (
    !Number.isSafeInteger(durationDays) ||
    durationDays < 1 ||
    durationDays > 365
  ) {
    throw new Error('Duration must be between 1 and 365 days.')
  }

  await checkWallet(provider, expectedAddress)
  const signer = await provider.getSigner(expectedAddress)

  const contract = new Contract(
    CROWDFUNDING_ADDRESS,
    CROWDFUNDING_ABI,
    signer
  )

  const duration = durationDays * 86400

  const tx = await contract.createProject(
    title.trim(),
    description.trim(),
    goalAmount,
    duration
  )

  const receipt = await tx.wait()

  if (!receipt || receipt.status !== 1) {
    throw new Error('Project creation failed.')
  }

  return receipt.hash
}

// Fund Project

export async function fundProject(
  provider: BrowserProvider,
  expectedAddress: string,
  projectId: number,
  amount: string
): Promise<string> {
  await checkNetwork(provider)
  checkProjectId(projectId)

  const fundingAmount = parseUnits(amount, 18)

  if (fundingAmount <= 0n) {
    throw new Error('Invalid funding amount.')
  }

  await checkWallet(provider, expectedAddress)
  const signer = await provider.getSigner(expectedAddress)
  const address = await signer.getAddress()

  const token = new Contract(TOKEN_ADDRESS, TOKEN_ABI, signer)

  const crowdfunding = new Contract(
    CROWDFUNDING_ADDRESS,
    CROWDFUNDING_ABI,
    signer
  )

  const project = await crowdfunding.getProject(projectId)
  const block = await provider.getBlock('latest')

  if (!block) {
    throw new Error('Unable to read blockchain time.')
  }

  if (BigInt(block.timestamp) >= project.deadline) {
    throw new Error('Funding period ended.')
  }

  const balance = await token.balanceOf(address)

  if (balance < fundingAmount) {
    throw new Error('Insufficient STC balance.')
  }

  const allowance = await token.allowance(address, CROWDFUNDING_ADDRESS)

  // Transaction 1: Approve exact amount

  if (allowance !== fundingAmount) {
    await checkWallet(provider, expectedAddress)

    const approvalTx = await token.approve(
      CROWDFUNDING_ADDRESS,
      fundingAmount
    )

    const approvalReceipt = await approvalTx.wait()

    if (!approvalReceipt || approvalReceipt.status !== 1) {
      throw new Error('Token approval failed.')
    }
  }

  // Transaction 2: Fund project

  await checkWallet(provider, expectedAddress)

  const tx = await crowdfunding.fundProject(projectId, fundingAmount)
  const receipt = await tx.wait()

  if (!receipt || receipt.status !== 1) {
    throw new Error('Project funding failed.')
  }

  return receipt.hash
}

// NEW 1: Read a user's contribution in STC

export async function getContribution(
  provider: BrowserProvider,
  projectId: number,
  address: string
): Promise<string> {
  await checkNetwork(provider)
  checkProjectId(projectId)

  const contract = new Contract(
    CROWDFUNDING_ADDRESS,
    CROWDFUNDING_ABI,
    provider
  )

  const amount = await contract.getContribution(projectId, address)

  return formatUnits(amount, 18)
}

// NEW 2: Claim funds after a successful project ends

export async function claimFunds(
  provider: BrowserProvider,
  expectedAddress: string,
  projectId: number
): Promise<string> {
  checkProjectId(projectId)
  await checkWallet(provider, expectedAddress)

  const signer = await provider.getSigner(expectedAddress)

  const contract = new Contract(
    CROWDFUNDING_ADDRESS,
    CROWDFUNDING_ABI,
    signer
  )

  const project = await contract.getProject(projectId)
  const block = await provider.getBlock('latest')

  if (project.creator.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new Error('Only the project creator can claim funds.')
  }

  if (!block) {
    throw new Error('Unable to read blockchain time.')
  }

  if (BigInt(block.timestamp) < project.deadline) {
    throw new Error('Funding period not ended.')
  }

  if (project.raised < project.goal) {
    throw new Error('Funding goal not reached.')
  }

  if (project.claimed) {
    throw new Error('Funds already claimed.')
  }

  await checkWallet(provider, expectedAddress)

  const tx = await contract.claimFunds(projectId)
  const receipt = await tx.wait()

  if (!receipt || receipt.status !== 1) {
    throw new Error('Claim failed.')
  }

  return receipt.hash
}

// NEW 3: Refund a contributor after a failed project ends

export async function refund(
  provider: BrowserProvider,
  expectedAddress: string,
  projectId: number
): Promise<string> {
  checkProjectId(projectId)
  await checkWallet(provider, expectedAddress)

  const signer = await provider.getSigner(expectedAddress)

  const contract = new Contract(
    CROWDFUNDING_ADDRESS,
    CROWDFUNDING_ABI,
    signer
  )

  const project = await contract.getProject(projectId)
  const block = await provider.getBlock('latest')

  if (!block) {
    throw new Error('Unable to read blockchain time.')
  }

  if (BigInt(block.timestamp) < project.deadline) {
    throw new Error('Funding period not ended.')
  }

  if (project.raised >= project.goal) {
    throw new Error('Funding goal reached. Refund is unavailable.')
  }

  const amount = await contract.getContribution(projectId, expectedAddress)

  if (amount <= 0n) {
    throw new Error('No contribution to refund.')
  }

  await checkWallet(provider, expectedAddress)

  const tx = await contract.refund(projectId)
  const receipt = await tx.wait()

  if (!receipt || receipt.status !== 1) {
    throw new Error('Refund failed.')
  }

  return receipt.hash
}
