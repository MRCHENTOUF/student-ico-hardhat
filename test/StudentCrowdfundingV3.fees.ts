import { expect } from 'chai';
import { network } from 'hardhat';
const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [{ title: 'Design', shareBps: 2000n }, { title: 'Delivery', shareBps: 8000n }];

describe('StudentCrowdfundingV3 - Platform commission', function () {
  async function setup(successful = true, amount = stc('1000')) {
    const [, creator, contributor, treasury, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract('EscrowTestToken');
    await token.waitForDeployment();
    const escrow = await ethers.deployContract('StudentCrowdfundingV3', [await token.getAddress(), treasury.address]);
    await escrow.waitForDeployment();
    const address = await escrow.getAddress();
    await (await escrow.connect(creator).createProject('Fee test', 'Local demo', amount, 3600, PLAN)).wait();
    const funded = successful ? amount : amount / 2n;
    await (await token.transfer(contributor.address, funded)).wait();
    await (await token.connect(contributor).approve(address, funded)).wait();
    await (await escrow.connect(contributor).fundProject(1n, funded)).wait();
    await networkHelpers.time.increaseTo(Number((await escrow.getProject(1n)).deadline));
    async function decide(id: bigint, support: boolean) {
      await (await escrow.connect(creator).submitMilestone(1n, id, 'ipfs://local-fee-test')).wait();
      await (await escrow.connect(contributor).castVote(1n, id, support)).wait();
      await networkHelpers.time.increaseTo(Number((await escrow.getVotingSession(1n, id)).endsAt));
      await (await escrow.connect(outsider).finalizeVote(1n, id)).wait();
    }
    return { creator, contributor, treasury, outsider, token, escrow, address, decide };
  }
  it('rejects a zero fee recipient', async function () {
    const token = await ethers.deployContract('EscrowTestToken');
    await token.waitForDeployment();
    await expect(ethers.deployContract('StudentCrowdfundingV3', [await token.getAddress(), ethers.ZeroAddress])).to.be.revertedWith('Invalid fee recipient');
  });
  it('takes no fee at funding, then pays 2% only on approved releases', async function () {
    const { creator, treasury, outsider, token, escrow, address, decide } = await setup();
    expect(await token.balanceOf(treasury.address)).to.equal(0n);
    expect(await escrow.totalPlatformFees()).to.equal(0n);
    expect((await ethers.provider.getCode(address)).length).to.be.at.most(2 + 2 * 24576);
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith('Milestone not approved');
    await decide(1n, true);
    await (await escrow.connect(outsider).releaseMilestone(1n, 1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc('196'));
    expect(await token.balanceOf(treasury.address)).to.equal(stc('4'));
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc('800'));
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith('Milestone not approved');
    await decide(2n, true);
    await (await escrow.releaseMilestone(1n, 2n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc('980'));
    expect(await token.balanceOf(treasury.address)).to.equal(stc('20'));
    expect(await escrow.totalPlatformFees()).to.equal(stc('20'));
    expect(await token.balanceOf(address)).to.equal(0n);
  });
  it('refunds failed funding in full with no fee', async function () {
    const { contributor, treasury, token, escrow, address } = await setup(false);
    await (await escrow.connect(contributor).refund(1n)).wait();
    expect(await token.balanceOf(contributor.address)).to.equal(stc('500'));
    expect(await token.balanceOf(treasury.address)).to.equal(0n);
    expect(await token.balanceOf(address)).to.equal(0n);
  });
  it('refunds the entire unreleased pool without extra fees on rejection', async function () {
    const { contributor, treasury, creator, token, escrow, address, decide } = await setup();
    await decide(1n, true);
    await (await escrow.releaseMilestone(1n, 1n)).wait();
    await decide(2n, false);
    await (await escrow.connect(contributor).refund(1n)).wait();
    expect(await token.balanceOf(contributor.address)).to.equal(stc('800'));
    expect(await token.balanceOf(creator.address)).to.equal(stc('196'));
    expect(await token.balanceOf(treasury.address)).to.equal(stc('4'));
    expect(await token.balanceOf(address)).to.equal(0n);
  });
  it('rounds fees cumulatively in base units', async function () {
    const { creator, treasury, token, escrow, address, decide } = await setup(true, 101n);
    await decide(1n, true);
    await (await escrow.releaseMilestone(1n, 1n)).wait();
    await decide(2n, true);
    await (await escrow.releaseMilestone(1n, 2n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(99n);
    expect(await token.balanceOf(treasury.address)).to.equal(2n);
    expect(await token.balanceOf(address)).to.equal(0n);
  });
});
