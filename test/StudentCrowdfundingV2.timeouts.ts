import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [
  { title: "Design", shareBps: 2000n },
  { title: "Delivery", shareBps: 8000n },
];
const PROOF = "ipfs://example-timeout-proof";
const WINDOW = 14n * 24n * 60n * 60n;

describe("StudentCrowdfundingV2 - Submission timeouts", function () {
  async function setup(successful = true) {
    const [, creator, alice, bob, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract("EscrowTestToken");
    await token.waitForDeployment();
    const escrow = await ethers.deployContract("StudentCrowdfundingV2Harness", [await token.getAddress()]);
    await escrow.waitForDeployment();
    const address = await escrow.getAddress();
    await (await escrow.connect(creator).createProject("Timeout project", "Proof deadlines", stc("1000"), 3600, PLAN)).wait();
    for (const [user, amount] of [[alice, stc("600")], [bob, successful ? stc("400") : stc("100")]] as const) {
      await (await token.transfer(user.address, amount)).wait();
      await (await token.connect(user).approve(address, amount)).wait();
      await (await escrow.connect(user).fundProject(1n, amount)).wait();
    }
    const fundingDeadline = (await escrow.getProject(1n)).deadline;
    async function closeFunding() {
      await networkHelpers.time.increaseTo(Number(fundingDeadline));
    }
    async function approve(id: bigint) {
      await (await escrow.connect(creator).submitMilestone(1n, id, PROOF)).wait();
      await (await escrow.connect(alice).castVote(1n, id, true)).wait();
      await networkHelpers.time.increaseTo(Number((await escrow.getVotingSession(1n, id)).endsAt));
      await (await escrow.connect(outsider).finalizeVote(1n, id)).wait();
    }
    async function release(id: bigint) {
      await (await escrow.connect(outsider).releaseMilestone(1n, id)).wait();
    }
    return { creator, alice, bob, outsider, token, escrow, address, fundingDeadline, closeFunding, approve, release };
  }

  it("schedules the first deadline from funding close and leaves later stages inactive", async function () {
    const { escrow, fundingDeadline } = await setup();
    expect(await escrow.SUBMISSION_DURATION()).to.equal(WINDOW);
    expect(await escrow.getSubmissionDeadline(1n, 1n)).to.equal(fundingDeadline + WINDOW);
    expect(await escrow.getSubmissionDeadline(1n, 2n)).to.equal(0n);
  });

  it("prevents cancellation during funding and before the proof deadline", async function () {
    const { escrow, outsider, closeFunding } = await setup();
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 1n)).to.be.revertedWith("Funding still active");
    await closeFunding();
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 1n)).to.be.revertedWith("Submission still active");
    expect(await escrow.isProjectCancelled(1n)).to.equal(false);
  });

  it("permits permissionless cancellation at the exact deadline and full refunds", async function () {
    const { escrow, outsider, alice, bob, token, address } = await setup();
    const deadline = await escrow.getSubmissionDeadline(1n, 1n);
    await networkHelpers.time.setNextBlockTimestamp(Number(deadline));
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 1n))
      .to.emit(escrow, "MilestoneTimedOut").withArgs(1n, 1n, deadline)
      .and.to.emit(escrow, "ProjectCancelled").withArgs(1n, 1n);
    expect(await escrow.isProjectCancelled(1n)).to.equal(true);
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(3n);
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(alice.address)).to.equal(stc("600"));
    expect(await token.balanceOf(bob.address)).to.equal(stc("400"));
    expect(await token.balanceOf(address)).to.equal(0n);
  });

  it("rejects proof submission at or after the deadline even before cancellation", async function () {
    const { escrow, creator } = await setup();
    await networkHelpers.time.setNextBlockTimestamp(Number(await escrow.getSubmissionDeadline(1n, 1n)));
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).to.be.revertedWith("Submission deadline passed");
    expect(await escrow.isProjectCancelled(1n)).to.equal(false);
  });

  it("accepts timely proof and lets voting continue past the submission deadline", async function () {
    const { escrow, creator, alice, outsider } = await setup();
    const deadline = await escrow.getSubmissionDeadline(1n, 1n);
    await networkHelpers.time.setNextBlockTimestamp(Number(deadline - 1n));
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 1n)).to.be.revertedWith("Milestone not pending");
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await networkHelpers.time.increaseTo(Number((await escrow.getVotingSession(1n, 1n)).endsAt));
    await (await escrow.connect(outsider).finalizeVote(1n, 1n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(2n);
  });

  it("starts the next deadline at release and refunds the unreleased amount on timeout", async function () {
    const { escrow, token, creator, alice, bob, outsider, address, closeFunding, approve } = await setup();
    await closeFunding();
    await approve(1n);
    expect(await escrow.getSubmissionDeadline(1n, 2n)).to.equal(0n);
    const releaseAt = BigInt(await networkHelpers.time.latest()) + 10n;
    await networkHelpers.time.setNextBlockTimestamp(Number(releaseAt));
    await (await escrow.connect(outsider).releaseMilestone(1n, 1n)).wait();
    const deadline = await escrow.getSubmissionDeadline(1n, 2n);
    expect(deadline).to.equal(releaseAt + WINDOW);
    await networkHelpers.time.increaseTo(Number(deadline));
    await (await escrow.connect(outsider).cancelExpiredMilestone(1n, 2n)).wait();
    expect(await escrow.getRefundableAmount(1n, alice.address)).to.equal(stc("480"));
    expect(await escrow.getRefundableAmount(1n, bob.address)).to.equal(stc("320"));
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc("200"));
    expect(await token.balanceOf(address)).to.equal(0n);
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
  });

  it("does not allow cancellation of an inactive future milestone", async function () {
    const { escrow, outsider } = await setup();
    await networkHelpers.time.increaseTo(Number(await escrow.getSubmissionDeadline(1n, 1n)));
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 2n)).to.be.revertedWith("Previous milestone not released");
  });

  it("preserves ordinary refunds when the original funding goal fails", async function () {
    const { escrow, outsider, alice, bob, closeFunding } = await setup(false);
    await closeFunding();
    await networkHelpers.time.increaseTo(Number(await escrow.getSubmissionDeadline(1n, 1n)));
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 1n)).to.be.revertedWith("Funding goal not reached");
    await (await escrow.connect(alice).refund(1n)).wait();
    await (await escrow.connect(bob).refund(1n)).wait();
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
  });

  it("prevents repeated cancellation and submission after cancellation", async function () {
    const { escrow, creator } = await setup();
    await networkHelpers.time.increaseTo(Number(await escrow.getSubmissionDeadline(1n, 1n)));
    await (await escrow.cancelExpiredMilestone(1n, 1n)).wait();
    await expect(escrow.cancelExpiredMilestone(1n, 1n)).to.be.revertedWith("Project cancelled");
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).to.be.revertedWith("Project cancelled");
  });

  it("keeps approved milestones releasable even after long inactivity and cannot cancel completed projects", async function () {
    const { escrow, outsider, closeFunding, approve, release } = await setup();
    await closeFunding();
    await approve(1n);
    await networkHelpers.time.increase(Number(WINDOW * 2n));
    await expect(escrow.connect(outsider).cancelExpiredMilestone(1n, 1n)).to.be.revertedWith("Milestone not pending");
    await release(1n);
    await approve(2n);
    await release(2n);
    await networkHelpers.time.increase(Number(WINDOW));
    await expect(escrow.cancelExpiredMilestone(1n, 2n)).to.be.revertedWith("Milestone not pending");
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
  });

  it("validates project and milestone identifiers for cancellation and deadline reads", async function () {
    const { escrow, closeFunding } = await setup();
    await closeFunding();
    await expect(escrow.cancelExpiredMilestone(99n, 1n)).to.be.revertedWith("Project not found");
    await expect(escrow.cancelExpiredMilestone(1n, 3n)).to.be.revertedWith("Milestone not found");
    await expect(escrow.getSubmissionDeadline(99n, 1n)).to.be.revertedWith("Project not found");
    await expect(escrow.getSubmissionDeadline(1n, 0n)).to.be.revertedWith("Milestone not found");
  });
});
