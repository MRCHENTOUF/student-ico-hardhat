import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.connect();
const stc = ethers.parseEther;
const PLAN = [
  { title: "Design", shareBps: 2000n },
  { title: "Development", shareBps: 3000n },
  { title: "Testing", shareBps: 3000n },
  { title: "Delivery", shareBps: 2000n },
];
const DURATION = 3600;
const PROOF = "ipfs://example-test-proof";
const PENDING = 0n;
const SUBMITTED = 1n;
const RELEASED = 4n;

describe("StudentCrowdfundingV2 - Local escrow tests", function () {
  async function setup() {
    const [tester, creator, alice, bob, outsider] = await ethers.getSigners();
    const token = await ethers.deployContract("EscrowTestToken");
    await token.waitForDeployment();
    const escrow = await ethers.deployContract("StudentCrowdfundingV2Harness", [await token.getAddress()]);
    await escrow.waitForDeployment();
    const escrowAddress = await escrow.getAddress();
    for (const user of [alice, bob]) {
      await (await token.transfer(user.address, stc("10000"))).wait();
      await (await token.connect(user).approve(escrowAddress, stc("10000"))).wait();
    }
    return { tester, creator, alice, bob, outsider, token, escrow, escrowAddress };
  }

  async function withProject() {
    const ctx = await setup();
    await (await ctx.escrow.connect(ctx.creator).createProject(
      "AI Study Assistant", "Student learning platform", stc("1000"), DURATION, PLAN
    )).wait();
    return ctx;
  }

  async function expire(escrow: Awaited<ReturnType<typeof setup>>["escrow"], id = 1n) {
    const project = await escrow.getProject(id);
    await networkHelpers.time.increaseTo(Number(project.deadline));
  }

  async function successfulProject() {
    const ctx = await withProject();
    await (await ctx.escrow.connect(ctx.alice).fundProject(1n, stc("600"))).wait();
    await (await ctx.escrow.connect(ctx.bob).fundProject(1n, stc("400"))).wait();
    await expire(ctx.escrow);
    return ctx;
  }

  it("creates a project with four pending milestones", async function () {
    const { escrow, creator } = await withProject();
    const p = await escrow.getProject(1n);
    expect(p.creator).to.equal(creator.address);
    expect(p.goal).to.equal(stc("1000"));
    expect(p.raised).to.equal(0n);
    expect(await escrow.getProjectCount()).to.equal(1n);
    expect(await escrow.getMilestoneCount(1n)).to.equal(4n);
    const stages = await escrow.getMilestones(1n);
    expect(stages.map((m) => m.shareBps)).to.deep.equal([2000n, 3000n, 3000n, 2000n]);
    expect(stages.every((m) => m.status === PENDING)).to.equal(true);
  });

  it("rejects an invalid total percentage", async function () {
    const { escrow, creator } = await setup();
    await expect(escrow.connect(creator).createProject("X", "Y", 100n, DURATION,
      [{ title: "Only", shareBps: 9000n }])).to.be.revertedWith("Milestone shares must total 100%");
  });

  it("rejects an empty plan, a zero share and more than 20 milestones", async function () {
    const { escrow, creator } = await setup();
    await expect(escrow.connect(creator).createProject("X", "Y", 100n, DURATION, []))
      .to.be.revertedWith("Invalid milestone count");
    await expect(escrow.connect(creator).createProject("X", "Y", 100n, DURATION,
      [{ title: "Zero", shareBps: 0n }, { title: "Rest", shareBps: 10000n }]))
      .to.be.revertedWith("Invalid milestone share");
    await expect(escrow.connect(creator).createProject("X", "Y", 100n, DURATION,
      Array.from({ length: 21 }, () => ({ title: "Stage", shareBps: 1n }))))
      .to.be.revertedWith("Invalid milestone count");
  });

  it("locks contributions in escrow and tracks them separately", async function () {
    const { escrow, token, alice, bob, creator, escrowAddress } = await withProject();
    await (await escrow.connect(alice).fundProject(1n, stc("400"))).wait();
    await (await escrow.connect(alice).fundProject(1n, stc("200"))).wait();
    await (await escrow.connect(bob).fundProject(1n, stc("400"))).wait();
    expect(await escrow.getContribution(1n, alice.address)).to.equal(stc("600"));
    expect(await escrow.getContribution(1n, bob.address)).to.equal(stc("400"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("1000"));
    expect(await token.balanceOf(escrowAddress)).to.equal(stc("1000"));
    expect(await token.balanceOf(creator.address)).to.equal(0n);
  });

  it("rejects zero contributions and rolls back a failed transfer", async function () {
    const { escrow, outsider } = await withProject();
    await expect(escrow.connect(outsider).fundProject(1n, 0n)).to.be.revertedWith("Invalid amount");
    await expect(escrow.connect(outsider).fundProject(1n, stc("1"))).to.be.revert(ethers);
    expect((await escrow.getProject(1n)).raised).to.equal(0n);
    expect(await escrow.getContribution(1n, outsider.address)).to.equal(0n);
  });

  it("rejects funding after the deadline", async function () {
    const { escrow, alice } = await withProject();
    await expire(escrow);
    await expect(escrow.connect(alice).fundProject(1n, stc("1"))).to.be.revertedWith("Funding closed");
  });

  it("rejects proof submission while funding is active", async function () {
    const { escrow, creator, alice } = await withProject();
    await (await escrow.connect(alice).fundProject(1n, stc("1000"))).wait();
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).to.be.revertedWith("Funding still active");
  });

  it("rejects submissions if the funding goal was missed", async function () {
    const { escrow, creator } = await withProject();
    await expire(escrow);
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).to.be.revertedWith("Funding goal not reached");
  });

  it("allows only the creator to submit a proof", async function () {
    const { escrow, alice } = await successfulProject();
    await expect(escrow.connect(alice).submitMilestone(1n, 1n, PROOF)).to.be.revertedWith("Only project creator");
  });

  it("validates proof length and prevents duplicate submissions", async function () {
    const { escrow, creator } = await successfulProject();
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, "")).to.be.revertedWith("Invalid proof length");
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, "a".repeat(513))).to.be.revertedWith("Invalid proof length");
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    const milestone = await escrow.getMilestone(1n, 1n);
    expect(milestone.status).to.equal(SUBMITTED);
    expect(milestone.proofURI).to.equal(PROOF);
    expect(milestone.submittedAt > 0n).to.equal(true);
    await expect(escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).to.be.revertedWith("Milestone not pending");
  });

  it("requires milestone order", async function () {
    const { escrow, creator } = await successfulProject();
    await expect(escrow.connect(creator).submitMilestone(1n, 2n, PROOF)).to.be.revertedWith("Previous milestone not released");
  });

  it("does not release pending or submitted milestones", async function () {
    const { escrow, creator } = await successfulProject();
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith("Milestone not approved");
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith("Milestone not approved");
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("1000"));
  });

  it("protects the test-only approval function", async function () {
    const { escrow, creator, alice } = await successfulProject();
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    await expect(escrow.connect(alice).approveMilestoneForTest(1n, 1n)).to.be.revertedWith("Only test controller");
    await expect(escrow.approveMilestoneForTest(1n, 2n)).to.be.revertedWith("Milestone not submitted");
  });

  it("pays only the creator and prevents a second release", async function () {
    const { escrow, creator, outsider, token, escrowAddress } = await successfulProject();
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    await (await escrow.approveMilestoneForTest(1n, 1n)).wait();
    await (await escrow.connect(outsider).releaseMilestone(1n, 1n)).wait();
    expect(await token.balanceOf(creator.address)).to.equal(stc("200"));
    expect(await token.balanceOf(outsider.address)).to.equal(0n);
    expect(await token.balanceOf(escrowAddress)).to.equal(stc("800"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("800"));
    expect((await escrow.getMilestone(1n, 1n)).status).to.equal(RELEASED);
    await expect(escrow.releaseMilestone(1n, 1n)).to.be.revertedWith("Milestone not approved");
  });

  it("releases all overfunded tokens, including rounding remainder", async function () {
    const { escrow, creator, alice, token, escrowAddress } = await withProject();
    const raised = stc("1001") + 7n;
    await (await escrow.connect(alice).fundProject(1n, raised)).wait();
    await expire(escrow);
    let cumulativeBps = 0n;
    for (let i = 0; i < PLAN.length; i++) {
      const milestoneId = BigInt(i + 1);
      await (await escrow.connect(creator).submitMilestone(1n, milestoneId, PROOF)).wait();
      await (await escrow.approveMilestoneForTest(1n, milestoneId)).wait();
      await (await escrow.releaseMilestone(1n, milestoneId)).wait();
      cumulativeBps += PLAN[i].shareBps;
      const expected = raised * cumulativeBps / 10000n;
      expect(await token.balanceOf(creator.address)).to.equal(expected);
      expect(await escrow.getRemainingFunds(1n)).to.equal(raised - expected);
    }
    expect((await escrow.getProject(1n)).released).to.equal(raised);
    expect(await token.balanceOf(escrowAddress)).to.equal(0n);
  });

  it("refunds only the original contributor after failed funding, once", async function () {
    const { escrow, alice, bob, token, escrowAddress } = await withProject();
    await (await escrow.connect(alice).fundProject(1n, stc("300"))).wait();
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("Funding still active");
    await expire(escrow);
    await expect(escrow.connect(bob).refund(1n)).to.be.revertedWith("No contribution to refund");
    const balance = await token.balanceOf(alice.address);
    await (await escrow.connect(alice).refund(1n)).wait();
    expect(await token.balanceOf(alice.address)).to.equal(balance + stc("300"));
    expect(await escrow.getContribution(1n, alice.address)).to.equal(0n);
    expect((await escrow.getProject(1n)).refunded).to.equal(stc("300"));
    expect(await escrow.getRemainingFunds(1n)).to.equal(0n);
    expect(await token.balanceOf(escrowAddress)).to.equal(0n);
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("No contribution to refund");
  });

  it("rejects ordinary refunds on successfully funded projects", async function () {
    const { escrow, alice } = await successfulProject();
    await expect(escrow.connect(alice).refund(1n)).to.be.revertedWith("Funding successful");
  });

  it("keeps funds for separate projects isolated in the accounting", async function () {
    const { escrow, creator, alice, bob, token, escrowAddress } = await withProject();
    await (await escrow.connect(creator).createProject("Other project", "Other goal", stc("1000"), DURATION, PLAN)).wait();
    await (await escrow.connect(alice).fundProject(1n, stc("1000"))).wait();
    await (await escrow.connect(bob).fundProject(2n, stc("300"))).wait();
    await expire(escrow, 2n);
    await (await escrow.connect(creator).submitMilestone(1n, 1n, PROOF)).wait();
    await (await escrow.approveMilestoneForTest(1n, 1n)).wait();
    await (await escrow.releaseMilestone(1n, 1n)).wait();
    await (await escrow.connect(bob).refund(2n)).wait();
    expect(await escrow.getRemainingFunds(1n)).to.equal(stc("800"));
    expect(await escrow.getRemainingFunds(2n)).to.equal(0n);
    expect(await token.balanceOf(escrowAddress)).to.equal(stc("800"));
  });
});
