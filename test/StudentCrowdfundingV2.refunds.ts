import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [
  { title: "Design", shareBps: 2000n },
  { title: "Delivery", shareBps: 8000n },
];
const PROOF = "ipfs://example-refund-proof";

describe("StudentCrowdfundingV2 - Proportional refunds", function () {
  async function setup(
    aliceAmount = stc("600"),
    bobAmount = stc("400"),
    creatorAmount = 0n,
    goal = stc("1000"),
    plan = PLAN,
  ) {
    const [, creator, alice, bob, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract("EscrowTestToken");
    await token.waitForDeployment();
    const escrow = await ethers.deployContract("StudentCrowdfundingV2Harness", [await token.getAddress()]);
    await escrow.waitForDeployment();
    const address = await escrow.getAddress();
    await (await escrow.connect(creator).createProject("Refund project", "Test proportional refunds", goal, 3600, plan)).wait();
    for (const [user, amount] of [[alice, aliceAmount], [bob, bobAmount], [creator, creatorAmount]] as const) {
      if (amount === 0n) continue;
      await (await token.transfer(user.address, amount)).wait();
      await (await token.connect(user).approve(address, amount)).wait();
      await (await escrow.connect(user).fundProject(1n, amount)).wait();
    }
    async function closeFunding() {
      await networkHelpers.time.increaseTo(Number((await escrow.getProject(1n)).deadline));
    }
    async function resolve(milestoneId: bigint, approve: boolean, voter = alice) {
      await (await escrow.connect(creator).submitMilestone(1n, milestoneId, PROOF)).wait();
      await (await escrow.connect(voter).castVote(1n, milestoneId, approve)).wait();
      await networkHelpers.time.increaseTo(Number((await escrow.getVotingSession(1n, milestoneId)).endsAt));
      await (await escrow.connect(outsider).finalizeVote(1n, milestoneId)).wait();
      if (approve) await (await escrow.connect(outsider).releaseMilestone(1n, milestoneId)).wait();
    }
    async function partialCancellation() {
      await closeFunding();
      await resolve(1n, true);
      await resolve(2n, false);
    }
    return { creator, alice, bob, outsider, token, escrow, address, closeFunding, resolve, partialCancellation };
  }

  it("rejects refunds before the funding deadline", async function () {
    const { escrow, alice } = await setup();
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(0n);
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("Funding still active");
  });

  it("rejects refunds on successfully funded projects that are not cancelled", async function () {
    const { escrow, alice, closeFunding, resolve } = await setup();
    await closeFunding();
    await resolve(1n, true);
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(0n);
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("Funding successful");
  });

  it("preserves full refunds when the original funding goal fails", async function () {
    const { escrow, token, alice, bob, address, closeFunding } = await setup(stc("60"), stc("40"));
    await closeFunding();
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(stc("60"));
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(alice.address)).to.equal(stc("60"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("40"));
    expect(await token.balanceOf(address)).to.equal(0n);
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
  });

  it("refunds the entire pool after rejection before any release", async function () {
    const { escrow, token, alice, bob, address, closeFunding, resolve } = await setup();
    await closeFunding();
    await resolve(1n, false);
    expect(await escrow.isProjectCancelled(1n)).to.equal(true);
    await expect(escrow.connect(alice).refund(1n)).to.emit(escrow, "ContributionRefunded").withArgs(1n, alice.address, stc("600"));
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(address)).to.equal(0n);
    expect((await escrow.getProject(1n)).refunded).to.equal(stc("1000"));
    expect(await escrow.refundedContributionWeight(1n)).to.equal(stc("1000"));
  });

  it("refunds only the unreleased amount proportionally after a partial release", async function () {
    const { escrow, token, creator, alice, bob, address, partialCancellation } = await setup();
    await partialCancellation();
    expect(await token.balanceOf(creator.address)).to.equal(stc("200"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("800"));
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(stc("480"));
    expect(await escrow.getRefundableAmount(1n, bob.address)).to.equal(stc("320"));
    await (await escrow.connect(alice).refund(1n)).wait();
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("320"));
    await (await escrow.connect(bob).refund(1n)).wait();
    const project = await escrow.getProject(1n);
    expect(project.raised).to.equal(stc("1000"));
    expect(project.released).to.equal(stc("200"));
    expect(project.refunded).to.equal(stc("800"));
    expect(await token.balanceOf(alice.address)).to.equal(stc("480"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("320"));
    expect(await token.balanceOf(address)).to.equal(0n);
  });

  it("prevents double refunds and claims by non-contributors", async function () {
    const { escrow, alice, outsider, partialCancellation } = await setup();
    await partialCancellation();
    await expect(escrow.connect(outsider).refund(1n)).to.be.revertedWith("No contribution to refund");
    await (await escrow.connect(alice).refund(1n)).wait();
    expect(await escrow.getContribution(1n, alice.address)).to.equal(0n);
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(0n);
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("No contribution to refund");
  });

  it("includes creator contributions and overfunding in the refund denominator", async function () {
    const { escrow, token, alice, bob, creator, address, partialCancellation } = await setup(stc("600"), stc("400"), stc("200"));
    await partialCancellation();
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("960"));
    expect(await escrow.getRefundableAmount(1n, creator.address)).to.equal(stc("160"));
    await (await escrow.connect(creator).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    await (await escrow.connect(alice).refund(1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc("400"));
    expect(await token.balanceOf(alice.address)).to.equal(stc("480"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("320"));
    expect(await token.balanceOf(address)).to.equal(0n);
  });

  it("handles zero-value claims and distributes rounding remainder exactly", async function () {
    const { escrow, token, alice, bob, creator, address, closeFunding, resolve } = await setup(1n, 2n, 4n, 7n, [
      { title: "First", shareBps: 5000n }, { title: "Second", shareBps: 5000n },
    ]);
    await closeFunding();
    await resolve(1n, true, bob);
    await resolve(2n, false, bob);
    expect(await escrow.getRemainingFunds(1n)).to.equal(4n);
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(0n);
    await (await escrow.connect(alice).refund(1n)).wait();
    expect(await escrow.getContribution(1n, alice.address)).to.equal(0n);
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("No contribution to refund");
    expect(await escrow.getRefundableAmount(1n, bob.address)).to.equal(1n);
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await escrow.getRefundableAmount(1n, creator.address)).to.equal(3n);
    await (await escrow.connect(creator).refund(1n)).wait();
    expect(await token.balanceOf(address)).to.equal(0n);
    expect((await escrow.getProject(1n)).refunded).to.equal(4n);
    expect(await escrow.refundedContributionWeight(1n)).to.equal(7n);
  });

  it("preserves the balance of other projects in the same escrow", async function () {
    const { escrow, token, creator, alice, bob, address, partialCancellation } = await setup();
    await (await escrow.connect(creator).createProject("Other", "Separate pool", stc("100"), 86400, PLAN)).wait();
    await (await token.transfer(bob.address, stc("100"))).wait();
    await (await token.connect(bob).approve(address, stc("100"))).wait();
    await (await escrow.connect(bob).fundProject(2n, stc("100"))).wait();
    await partialCancellation();
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
    expect(await escrow.getRemainingFunds(2n)).to.equal(stc("100"));
    expect(await token.balanceOf(address)).to.equal(stc("100"));
    expect(await escrow.getContribution(2n, bob.address)).to.equal(stc("100"));
  });

  it("rejects nonexistent projects in both refund and preview", async function () {
    const { escrow, alice } = await setup();
    await expect(escrow.connect(alice).refund(99n)).to.be.revertedWith("Project not found");
    await expect(escrow.getRefundableAmount(99n, alice.address)).to.be.revertedWith("Project not found");
  });
});
