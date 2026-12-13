import { expect } from "chai";
import { network } from "hardhat";

describe("StudentCrowdfunding", function () {

  async function setup() {

    const { ethers, networkHelpers } = await network.create();

    const [owner, creator, contributor, other] =
      await ethers.getSigners();

    const token = await ethers.deployContract("StudentCoin");

    const crowdfunding = await ethers.deployContract(
      "StudentCrowdfunding",
      [await token.getAddress()]
    );

    const stc = (amount: string) =>
      ethers.parseUnits(amount, 18);

    const goal = stc("100");

    const duration = 3600;

    // Distribute test tokens

    await token.transfer(contributor.address, stc("200"));

    await token.transfer(other.address, stc("200"));

    // Approve crowdfunding contract

    await token.connect(contributor).approve(
      await crowdfunding.getAddress(),
      stc("200")
    );

    // Create test project

    await crowdfunding.connect(creator).createProject(
      "AI Study Assistant",
      "Artificial intelligence for students",
      goal,
      duration
    );

    return {
      ethers,
      networkHelpers,
      owner,
      creator,
      contributor,
      other,
      token,
      crowdfunding,
      stc,
      goal,
      duration
    };
  }

  // Test 1: Create project

  it("Should create a new project", async function () {

    const { crowdfunding, creator, goal } = await setup();

    const project = await crowdfunding.getProject(1);

    expect(project.id).to.equal(1n);

    expect(project.creator).to.equal(creator.address);

    expect(project.title).to.equal("AI Study Assistant");

    expect(project.goal).to.equal(goal);

    expect(project.raised).to.equal(0n);

    expect(await crowdfunding.getProjectCount())
      .to.equal(1n);
  });

  // Test 2: Invalid project information

  it("Should reject invalid project information", async function () {

    const { crowdfunding, creator, goal } = await setup();

    await expect(
      crowdfunding.connect(creator).createProject(
        "", "Description", goal, 3600
      )
    ).to.be.revertedWith("Title is required");

    await expect(
      crowdfunding.connect(creator).createProject(
        "Project", "", goal, 3600
      )
    ).to.be.revertedWith("Description is required");

    await expect(
      crowdfunding.connect(creator).createProject(
        "Project", "Description", 0, 3600
      )
    ).to.be.revertedWith("Invalid funding goal");

    await expect(
      crowdfunding.connect(creator).createProject(
        "Project", "Description", goal, 0
      )
    ).to.be.revertedWith("Invalid duration");
  });

  // Test 3: Invalid project ID

  it("Should reject nonexistent projects", async function () {

    const { crowdfunding, contributor, stc } = await setup();

    await expect(
      crowdfunding.connect(contributor).fundProject(99, stc("10"))
    ).to.be.revertedWith("Project does not exist");
  });

  // Test 4: Fund project

  it("Should allow contributors to fund a project", async function () {

    const {
      crowdfunding,
      token,
      contributor,
      stc
    } = await setup();

    await crowdfunding.connect(contributor).fundProject(
      1,
      stc("40")
    );

    const project = await crowdfunding.getProject(1);

    expect(project.raised).to.equal(stc("40"));

    expect(
      await crowdfunding.getContribution(1, contributor.address)
    ).to.equal(stc("40"));

    expect(
      await token.balanceOf(await crowdfunding.getAddress())
    ).to.equal(stc("40"));

    expect(
      await token.balanceOf(contributor.address)
    ).to.equal(stc("160"));
  });

  // Test 5: Zero contribution

  it("Should reject zero contributions", async function () {

    const { crowdfunding, contributor } = await setup();

    await expect(
      crowdfunding.connect(contributor).fundProject(1, 0)
    ).to.be.revertedWith("Invalid amount");
  });

  // Test 6: Missing token approval

 // Test 6: Missing token approval

it("Should reject contributions without approval", async function () {

  const { ethers, crowdfunding, other, stc } = await setup();

  await expect(
    crowdfunding.connect(other).fundProject(1, stc("10"))
  ).to.be.revert(ethers);

  const project = await crowdfunding.getProject(1);

  expect(project.raised).to.equal(0n);

  expect(
    await crowdfunding.getContribution(1, other.address)
  )
  .to.equal(0n);
});

  // Test 7: Funding after deadline

  it("Should reject funding after the deadline", async function () {

    const {
      crowdfunding,
      contributor,
      networkHelpers,
      duration,
      stc
    } = await setup();

    await networkHelpers.time.increase(duration);

    await expect(
      crowdfunding.connect(contributor).fundProject(1, stc("10"))
    ).to.be.revertedWith("Funding period ended");
  });

  // Test 8: Early withdrawal and refund

  it("Should prevent claims and refunds before deadline", async function () {

    const {
      crowdfunding,
      creator,
      contributor,
      stc
    } = await setup();

    await crowdfunding.connect(contributor).fundProject(
      1, stc("100")
    );

    await expect(
      crowdfunding.connect(creator).claimFunds(1)
    ).to.be.revertedWith("Funding period not ended");

    await expect(
      crowdfunding.connect(contributor).refund(1)
    ).to.be.revertedWith("Funding period not ended");
  });

  // Test 9: Unauthorized withdrawal

  it("Should prevent unauthorized claims", async function () {

    const {
      crowdfunding,
      contributor,
      networkHelpers,
      duration,
      stc
    } = await setup();

    await crowdfunding.connect(contributor).fundProject(
      1, stc("100")
    );

    await networkHelpers.time.increase(duration);

    await expect(
      crowdfunding.connect(contributor).claimFunds(1)
    ).to.be.revertedWith("Only creator can claim funds");
  });

  // Test 10: Successful project

  it("Should release funds after successful crowdfunding", async function () {

    const {
      crowdfunding,
      token,
      creator,
      contributor,
      networkHelpers,
      duration,
      stc
    } = await setup();

    await crowdfunding.connect(contributor).fundProject(
      1, stc("100")
    );

    await networkHelpers.time.increase(duration);

    await expect(
      crowdfunding.connect(contributor).refund(1)
    ).to.be.revertedWith("Funding goal reached");

    await crowdfunding.connect(creator).claimFunds(1);

    expect(
      await token.balanceOf(creator.address)
    ).to.equal(stc("100"));

    expect(
      await token.balanceOf(await crowdfunding.getAddress())
    ).to.equal(0n);

    const project = await crowdfunding.getProject(1);

    expect(project.claimed).to.equal(true);

    await expect(
      crowdfunding.connect(creator).claimFunds(1)
    ).to.be.revertedWith("Funds already claimed");
  });

  // Test 11: Failed project and refund

  it("Should refund contributors when funding fails", async function () {

    const {
      crowdfunding,
      token,
      creator,
      contributor,
      networkHelpers,
      duration,
      stc
    } = await setup();

    await crowdfunding.connect(contributor).fundProject(
      1, stc("40")
    );

    await networkHelpers.time.increase(duration);

    await expect(
      crowdfunding.connect(creator).claimFunds(1)
    ).to.be.revertedWith("Funding goal not reached");

    await crowdfunding.connect(contributor).refund(1);

    expect(
      await token.balanceOf(contributor.address)
    ).to.equal(stc("200"));

    expect(
      await crowdfunding.getContribution(1, contributor.address)
    ).to.equal(0n);

    await expect(
      crowdfunding.connect(contributor).refund(1)
    ).to.be.revertedWith("No contribution to refund");
  });

  // Test 12: Independent projects

  it("Should keep project contributions separate", async function () {

    const {
      crowdfunding,
      creator,
      contributor,
      stc
    } = await setup();

    await crowdfunding.connect(creator).createProject(
      "Smart Agriculture",
      "IoT for agriculture",
      stc("100"),
      3600
    );

    await crowdfunding.connect(contributor).fundProject(
      1, stc("30")
    );

    await crowdfunding.connect(contributor).fundProject(
      2, stc("20")
    );

    const project1 = await crowdfunding.getProject(1);

    const project2 = await crowdfunding.getProject(2);

    expect(project1.raised).to.equal(stc("30"));

    expect(project2.raised).to.equal(stc("20"));

    expect(
      await crowdfunding.getProjectCount()
    ).to.equal(2n);
  });
it("Should support multiple contributors", async function () {

  const {
    crowdfunding,
    token,
    contributor,
    other,
    stc
  } = await setup();

  await token.connect(other).approve(
    await crowdfunding.getAddress(),
    stc("50")
  );

  await crowdfunding.connect(contributor).fundProject(
    1, stc("60")
  );

  await crowdfunding.connect(other).fundProject(
    1, stc("50")
  );

  const project = await crowdfunding.getProject(1);

  expect(project.raised).to.equal(stc("110"));

  expect(
    await crowdfunding.getContribution(1, contributor.address)
  ).to.equal(stc("60"));

  expect(
    await crowdfunding.getContribution(1, other.address)
  ).to.equal(stc("50"));

});
it("Should allow funding above the project goal", async function () {

  const {
    crowdfunding,
    token,
    creator,
    contributor,
    networkHelpers,
    duration,
    stc
  } = await setup();

  await crowdfunding.connect(contributor).fundProject(
    1, stc("150")
  );

  await networkHelpers.time.increase(duration);

  await crowdfunding.connect(creator).claimFunds(1);

  expect(
    await token.balanceOf(creator.address)
  ).to.equal(stc("150"));

  expect(
    await token.balanceOf(await crowdfunding.getAddress())
  ).to.equal(0n);

});
it("Should refund multiple contributors independently", async function () {

  const {
    crowdfunding,
    token,
    contributor,
    other,
    networkHelpers,
    duration,
    stc
  } = await setup();

  await token.connect(other).approve(
    await crowdfunding.getAddress(),
    stc("20")
  );

  await crowdfunding.connect(contributor).fundProject(
    1, stc("30")
  );

  await crowdfunding.connect(other).fundProject(
    1, stc("20")
  );

  await networkHelpers.time.increase(duration);

  await crowdfunding.connect(contributor).refund(1);

  expect(
    await token.balanceOf(await crowdfunding.getAddress())
  ).to.equal(stc("20"));

  await crowdfunding.connect(other).refund(1);

  expect(
    await token.balanceOf(contributor.address)
  ).to.equal(stc("200"));

  expect(
    await token.balanceOf(other.address)
  ).to.equal(stc("200"));

  expect(
    await token.balanceOf(await crowdfunding.getAddress())
  ).to.equal(0n);

});
});