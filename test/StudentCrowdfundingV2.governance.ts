import { expect } from "chai";
import { network } from "hardhat";

// Exercise the actual deployment candidate, never the approval test harness.
const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [
  { title: "Design", shareBps: 2000n },
  { title: "Delivery", shareBps: 8000n },
];
const PROOF = "ipfs://example-governance-proof";

describe("StudentCrowdfundingV2 - Deployment candidate governance", function () {
  async function setup(successful = true) {
    const [, creator, alice, bob, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract("EscrowTestToken");
    await token.waitForDeployment();
    const escrow = await ethers.deployContract("StudentCrowdfundingV2", [await token.getAddress()]);
    await escrow.waitForDeployment();
    const address = await escrow.getAddress();
    await (await escrow.connect(creator).createProject("Governance project", "End to end test", stc("1000"), 3600, PLAN)).wait();
    for (const [user, amount] of [[alice, stc("600")], [bob, successful ? stc("400") : stc("100")]] as const) {
      await (await token.transfer(user.address, amount)).wait();
      await (await token.connect(user).approve(address, amount)).wait();
      await (await escrow.connect(user).fundProject(1n, amount)).wait();
    }
    await networkHelpers.time.increaseTo(Number((await escrow.getProject(1n)).deadline));
    async function decide(id: bigint, support: boolean) {
      await (await escrow.connect(creator).submitMilestone(1n, id, PROOF)).wait();
      await (await escrow.connect(alice).castVote(1n, id, support)).wait();
      await networkHelpers.time.increaseTo(Number((await escrow.getVotingSession(1n, id)).endsAt));
      await (await escrow.connect(outsider).finalizeVote(1n, id)).wait();
    }
    return { creator, alice, bob, outsider, token, escrow, address, decide };
  }

  it("rejects zero and externally owned token addresses", async function () {
    const [, user] = await ethers.getSigners();
    await expect(ethers.deployContract("StudentCrowdfundingV2", [ethers.ZeroAddress]))
      .to.be.revertedWith("Invalid token address");
    await expect(ethers.deployContract("StudentCrowdfundingV2", [user.address]))
      .to.be.revertedWith("Token is not a contract");
  });

  it("deploys real V2 within the EIP-170 runtime size limit", async function () {
    const { address } = await setup();
    const code = await ethers.provider.getCode(address);
    const size = (code.length - 2) / 2;
    console.log(`      V2 runtime bytecode: ${size} / 24576 bytes`);
    expect(size).to.be.greaterThan(0);
    expect(size).to.be.at.most(24576);
  });

  it("exposes no test approval function and prevents an unapproved payout", async function () {
    const { escrow, address, creator, outsider, token } = await setup();
    expect(escrow.interface.hasFunction("approveMilestoneForTest")).to.equal(false);
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    const testInterface = new ethers.Interface(["function approveMilestoneForTest(uint256,uint256)"]);
    await expect(outsider.sendTransaction({ to: address, data: testInterface.encodeFunctionData("approveMilestoneForTest", [1n, 1n]) }))
      .to.be.revert(ethers);
    await expect(escrow.connect(creator).releaseMilestone(1n, 1n)).to.be.revertedWith("Milestone not approved");
    expect(await token.balanceOf(address)).to.equal(stc("1000"));
  });

  it("completes two milestones through actual votes and releases every token", async function () {
    const { escrow, creator, outsider, token, address, decide } = await setup();
    await decide(1n, true);
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(2n);
    await (await escrow.connect(outsider).releaseMilestone(1n, 1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc("200"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("800"));
    await decide(2n, true);
    await (await escrow.connect(outsider).releaseMilestone(1n, 2n)).wait();
    const project = await escrow.getProject(1n);
    expect(project.released).to.equal(stc("1000"));
    expect(project.refunded).to.equal(0n);
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
    expect(await token.balanceOf(creator.address)).to.equal(stc("1000"));
    expect(await token.balanceOf(address)).to.equal(0n);
  });

  it("refunds the residual pool after actual rejection of a later milestone", async function () {
    const { escrow, creator, alice, bob, outsider, token, address, decide } = await setup();
    await decide(1n, true);
    await (await escrow.connect(outsider).releaseMilestone(1n, 1n)).wait();
    await decide(2n, false);
    expect(await escrow.isProjectCancelled(1n)).to.equal(true);
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(stc("480"));
    expect(await escrow.getRefundableAmount(1n, bob.address)).to.equal(stc("320"));
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc("200"));
    expect(await token.balanceOf(alice.address)).to.equal(stc("480"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("320"));
    expect(await token.balanceOf(address)).to.equal(0n);
    const project = await escrow.getProject(1n);
    expect(project.released + project.refunded).to.equal(project.raised);
  });

  it("allows permissionless timeout cancellation and recovery of the entire pool", async function () {
    const { escrow, alice, bob, outsider, token, address } = await setup();
    await networkHelpers.time.increaseTo(Number(await escrow.getSubmissionDeadline(1n, 1n)));
    await (await escrow.connect(outsider).cancelExpiredMilestone(1n, 1n)).wait();
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(alice.address)).to.equal(stc("600"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("400"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
    expect(await token.balanceOf(address)).to.equal(0n);
  });

  it("returns every contribution if the original funding goal is missed", async function () {
    const { escrow, alice, bob, token, address } = await setup(false);
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(alice.address)).to.equal(stc("600"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("100"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
    expect(await token.balanceOf(address)).to.equal(0n);
  });
});
