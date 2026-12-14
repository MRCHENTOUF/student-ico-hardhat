import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [
  { title: "Design", shareBps: 2000n },
  { title: "Delivery", shareBps: 8000n },
];
const PROOF = "ipfs://example-finalization-proof";
const APPROVED = 2n;
const REJECTED = 3n;
const RELEASED = 4n;

describe("StudentCrowdfundingV2 - Vote finalization", function () {
  async function setup(
    aliceAmount = stc("600"),
    bobAmount = stc("400"),
    creatorAmount = stc("200"),
    openVoting = true,
  ) {
    const [, creator, alice, bob, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract("EscrowTestToken");
    await token.waitForDeployment();
    const escrow = await ethers.deployContract("StudentCrowdfundingV2Harness", [await token.getAddress()]);
    await escrow.waitForDeployment();
    const address = await escrow.getAddress();
    for (const [user, amount] of [[alice, aliceAmount], [bob, bobAmount], [creator, creatorAmount]] as const) {
      if (amount === 0n) continue;
      await (await token.transfer(user.address, amount)).wait();
      await (await token.connect(user).approve(address, amount)).wait();
    }
    await (await escrow.connect(creator).createProject("Finalization project", "Test vote resolution", stc("1000"), 3600, PLAN)).wait();
    for (const [user, amount] of [[alice, aliceAmount], [bob, bobAmount], [creator, creatorAmount]] as const) {
      if (amount > 0n) await (await escrow.connect(user).fundProject(1n, amount)).wait();
    }
    const project = await escrow.getProject(1n);
    await networkHelpers.time.increaseTo(Number(project.deadline));
    if (openVoting) await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    async function closeVoting(milestoneId = 1n) {
      const session = await escrow.getVotingSession(1n, milestoneId);
      await networkHelpers.time.increaseTo(Number(session.endsAt));
    }
    return { creator, alice, bob, outsider, token, escrow, address, closeVoting };
  }

  it("prevents finalization before the deadline even when all votes are cast", async function () {
    const { escrow, alice, bob } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await (await escrow.connect(bob).castVote(1n, 1n, true)).wait();
    await expect(escrow.finalizeVote(1n, 1n)).to.be.revertedWith("Voting still active");
    expect((await escrow.getVotingSession(1n, 1n)).finalized).to.equal(false);
  });

  it("allows anyone to finalize a YES majority and moves no tokens until release", async function () {
    const { escrow, alice, bob, outsider, creator, token, address, closeVoting } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await (await escrow.connect(bob).castVote(1n, 1n, false)).wait();
    await closeVoting();
    const balance = await token.balanceOf(creator.address);
    await expect(escrow.connect(outsider).finalizeVote(1n, 1n))
      .to.emit(escrow, "VoteFinalized").withArgs(1n, 1n, stc("600"), stc("400"), stc("500"), true);
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(APPROVED);
    expect((await escrow.getVotingSession(1n, 1n)).finalized).to.equal(true);
    expect(await escrow.isProjectCancelled(1n)).to.equal(false);
    expect(await token.balanceOf(address)).to.equal(stc("1200"));
    expect(await token.balanceOf(creator.address)).to.equal(balance);
    await (await escrow.connect(outsider).releaseMilestone(1n, 1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(balance + stc("240"));
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(RELEASED);
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("960"));
  });

  it("accepts exactly 50 percent quorum with a YES majority", async function () {
    const { escrow, alice, closeVoting } = await setup(stc("500"), stc("500"));
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(APPROVED);
  });

  it("rejects a unanimous YES vote below quorum and cancels the project", async function () {
    const { escrow, bob, closeVoting } = await setup();
    await (await escrow.connect(bob).castVote(1n, 1n, true)).wait();
    await closeVoting();
    await expect(escrow.finalizeVote(1n, 1n)).to.emit(escrow, "ProjectCancelled").withArgs(1n, 1n);
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(REJECTED);
    expect(await escrow.isProjectCancelled(1n)).to.equal(true);
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("1200"));
  });

  it("rounds quorum up when eligible voting weight is odd", async function () {
    const { escrow, alice, closeVoting } = await setup(stc("500"), stc("500") + 1n, 0n);
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await closeVoting();
    await expect(escrow.finalizeVote(1n, 1n)).to.emit(escrow, "VoteFinalized")
      .withArgs(1n, 1n, stc("500"), 0n, stc("500") + 1n, false);
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(REJECTED);
  });

  it("rejects a tied vote even with full participation", async function () {
    const { escrow, alice, bob, closeVoting } = await setup(stc("500"), stc("500"));
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await (await escrow.connect(bob).castVote(1n, 1n, false)).wait();
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(REJECTED);
  });

  it("rejects a NO majority", async function () {
    const { escrow, alice, bob, closeVoting } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, false)).wait();
    await (await escrow.connect(bob).castVote(1n, 1n, true)).wait();
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(REJECTED);
  });

  it("rejects a session with no votes", async function () {
    const { escrow, closeVoting } = await setup();
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(REJECTED);
  });

  it("rejects zero eligible weight when only the creator funded the project", async function () {
    const { escrow, closeVoting } = await setup(0n, 0n, stc("1000"));
    expect((await escrow.getVotingSession(1n, 1n)).eligibleWeight).to.equal(0n);
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(REJECTED);
    expect(await escrow.isProjectCancelled(1n)).to.equal(true);
  });

  it("rejects nonexistent projects, milestones and sessions", async function () {
    const { escrow } = await setup(undefined, undefined, undefined, false);
    await expect(escrow.finalizeVote(99n, 1n)).to.be.revertedWith("Project not found");
    await expect(escrow.finalizeVote(1n, 99n)).to.be.revertedWith("Milestone not found");
    await expect(escrow.finalizeVote(1n, 1n)).to.be.revertedWith("Voting not open");
  });

  it("prevents double finalization and further progress after rejection", async function () {
    const { escrow, creator, closeVoting } = await setup();
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    await expect(escrow.finalizeVote(1n, 1n)).to.be.revertedWith("Voting finalized");
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith("Project cancelled");
    await expect(escrow.connect(creator).submitMilestone(1n, 2n, PROOF)).to.be.revertedWith("Project cancelled");
  });

  it("finalizes sequential milestones independently without using test-only approval", async function () {
    const { escrow, creator, alice, closeVoting } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await closeVoting();
    await (await escrow.finalizeVote(1n, 1n)).wait();
    await expect(escrow.finalizeVote(1n, 1n)).to.be.revertedWith("Voting finalized");
    await (await escrow.releaseMilestone(1n, 1n)).wait();
    await (await escrow.connect(creator).submitMilestone(1n, 2n, PROOF)).wait();
    await (await escrow.connect(alice).castVote(1n, 2n, false)).wait();
    await closeVoting(2n);
    await (await escrow.finalizeVote(1n, 2n)).wait();
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(RELEASED);
    expect((await escrow.getMilestone(1n, 2n)).status).to.equal(REJECTED);
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("960"));
    expect(await escrow.isProjectCancelled(1n)).to.equal(true);
  });
});
