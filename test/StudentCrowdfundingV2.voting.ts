import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [
  { title: "Design", shareBps: 2000n },
  { title: "Delivery", shareBps: 8000n },
];
const DURATION = 3600;
const PROOF = "ipfs://example-voting-proof";

describe("StudentCrowdfundingV2 - Voting", function () {
  async function setup(openVoting = true) {
    const [tester, creator, alice, bob, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract("EscrowTestToken");
    await token.waitForDeployment();
    const escrow = await ethers.deployContract("StudentCrowdfundingV2Harness", [await token.getAddress()]);
    await escrow.waitForDeployment();
    const address = await escrow.getAddress();
    for (const user of [creator, alice, bob]) {
      await (await token.transfer(user.address, stc("10000"))).wait();
      await (await token.connect(user).approve(address, stc("10000"))).wait();
    }
    await (await escrow.connect(creator).createProject("Voting project", "Test governance", stc("1000"), DURATION, PLAN)).wait();
    await (await escrow.connect(alice).fundProject(1n, stc("600"))).wait();
    await (await escrow.connect(bob).fundProject(1n, stc("400"))).wait();
    await (await escrow.connect(creator).fundProject(1n, stc("200"))).wait();
    const project = await escrow.getProject(1n);
    await networkHelpers.time.increaseTo(Number(project.deadline));
    if (openVoting) {
      await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    }
    return { tester, creator, alice, bob, outsider, token, escrow, address };
  }

  it("opens a three-day session excluding the creator's contribution", async function () {
    const { escrow } = await setup();
    const session = await escrow.getVotingSession(1n, 1n);
    expect(session.endsAt - session.startsAt).to.equal(259200n);
    expect(session.eligibleWeight).to.equal(stc("1000"));
    expect(session.yesWeight).to.equal(0n);
    expect(session.noWeight).to.equal(0n);
    expect(session.finalized).to.equal(false);
  });

  it("counts YES and NO using actual contribution weights without releasing funds", async function () {
    const { escrow, alice, bob, token, address } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await (await escrow.connect(bob).castVote(1n, 1n, false)).wait();
    const session = await escrow.getVotingSession(1n, 1n);
    expect(session.yesWeight).to.equal(stc("600"));
    expect(session.noWeight).to.equal(stc("400"));
    expect(await escrow.hasVoted(1n, 1n, alice.address)).to.equal(true);
    expect(await escrow.hasVoted(1n, 1n, bob.address)).to.equal(true);
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(1n);
    expect(session.finalized).to.equal(false);
    expect(await token.balanceOf(address)).to.equal(stc("1200"));
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith("Milestone not approved");
  });

  it("rejects a repeated vote even when changing the choice", async function () {
    const { escrow, alice } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    await expect(escrow.connect(alice).castVote(1n, 1n, true)).to.be.revertedWith("Already voted");
    await expect(escrow.connect(alice).castVote(1n, 1n, false)).to.be.revertedWith("Already voted");
    const session = await escrow.getVotingSession(1n, 1n);
    expect(session.yesWeight).to.equal(stc("600"));
    expect(session.noWeight).to.equal(0n);
  });

  it("rejects creator votes even when the creator contributed STC", async function () {
    const { escrow, creator } = await setup();
    expect(await escrow.getContribution(1n, creator.address)).to.equal(stc("200"));
    await expect(escrow.connect(creator).castVote(1n, 1n, true)).to.be.revertedWith("Creator cannot vote");
  });

  it("rejects votes from addresses without a contribution", async function () {
    const { escrow, outsider } = await setup();
    await expect(escrow.connect(outsider).castVote(1n, 1n, true)).to.be.revertedWith("No contribution");
    expect(await escrow.hasVoted(1n, 1n, outsider.address)).to.equal(false);
  });

  it("rejects voting before submission and rejects invalid IDs", async function () {
    const { escrow, alice } = await setup(false);
    await expect(escrow.connect(alice).castVote(1n, 1n, true)).to.be.revertedWith("Milestone not submitted");
    await expect(escrow.connect(alice).castVote(99n, 1n, true)).to.be.revertedWith("Project not found");
    await expect(escrow.connect(alice).castVote(1n, 99n, true)).to.be.revertedWith("Milestone not found");
  });

  it("rejects votes after the voting deadline", async function () {
    const { escrow, alice } = await setup();
    const session = await escrow.getVotingSession(1n, 1n);
    await networkHelpers.time.increaseTo(Number(session.endsAt));
    await expect(escrow.connect(alice).castVote(1n, 1n, true)).to.be.revertedWith("Voting closed");
  });

  it("tracks votes separately for each milestone", async function () {
    const { escrow, creator, alice } = await setup();
    await (await escrow.connect(alice).castVote(1n, 1n, true)).wait();
    // Only the local harness can simulate approval at this development stage.
    await (await escrow.approveMilestoneForTest(1n, 1n)).wait();
    await (await escrow.releaseMilestone(1n, 1n)).wait();
    await (await escrow.connect(creator).submitMilestone(1n, 2n, PROOF)).wait();
    expect(await escrow.hasVoted(1n, 2n, alice.address)).to.equal(false);
    await (await escrow.connect(alice).castVote(1n, 2n, false)).wait();
    expect((await escrow.getVotingSession(1n, 1n)).yesWeight).to.equal(stc("600"));
    expect((await escrow.getVotingSession(1n, 2n)).noWeight).to.equal(stc("600"));
  });
});
