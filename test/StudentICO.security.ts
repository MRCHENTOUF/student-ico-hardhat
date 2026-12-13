import { expect } from "chai";
import { network } from "hardhat";

describe("StudentICO Security", function () {

  async function setup() {

    const { ethers } = await network.create();

    const [owner, buyer] = await ethers.getSigners();

    const price = ethers.parseEther("0.001");

    const token = await ethers.deployContract("StudentCoin");

    const ico = await ethers.deployContract("StudentICO", [
      await token.getAddress(),
      price
    ]);

    await token.transfer(
      await ico.getAddress(),
      ethers.parseUnits("10", 18)
    );

    return { ethers, owner, buyer, token, ico, price };
  }

  // Test 1: Correct payment

  it("Should accept a valid purchase", async function () {

    const { ethers, buyer, token, ico, price } = await setup();

    await ico.connect(buyer).buyTokens(1, {
      value: price
    });

    expect(await token.balanceOf(buyer.address))
      .to.equal(ethers.parseUnits("1", 18));

    expect(await ico.tokensSold()).to.equal(1n);
  });

  // Test 2: Zero amount

  it("Should reject zero tokens", async function () {

    const { buyer, ico } = await setup();

    await expect(
      ico.connect(buyer).buyTokens(0)
    ).to.be.revertedWith("Amount must be greater than zero");
  });

  // Test 3: Insufficient payment

  it("Should reject insufficient ETH", async function () {

    const { buyer, ico, price } = await setup();

    await expect(
      ico.connect(buyer).buyTokens(1, {
        value: price / 2n
      })
    ).to.be.revertedWith("Incorrect ETH amount");
  });

  // Test 4: Overpayment

  it("Should reject excess ETH", async function () {

    const { buyer, ico, price } = await setup();

    await expect(
      ico.connect(buyer).buyTokens(1, {
        value: price * 2n
      })
    ).to.be.revertedWith("Incorrect ETH amount");
  });

  // Test 5: Insufficient tokens

  it("Should reject purchases above available supply", async function () {

    const { buyer, ico, price } = await setup();

    await expect(
      ico.connect(buyer).buyTokens(11, {
        value: price * 11n
      })
    ).to.be.revertedWith("Not enough tokens in ICO");
  });

  // Test 6: Unauthorized withdrawal

  it("Should prevent unauthorized withdrawals", async function () {

    const { buyer, ico, price } = await setup();

    await ico.connect(buyer).buyTokens(1, {
      value: price
    });

    await expect(
      ico.connect(buyer).withdraw()
    ).to.be.revertedWith("Only owner can withdraw");
  });

  // Test 7: Owner withdrawal

  it("Should allow the owner to withdraw ETH", async function () {

    const { ethers, owner, buyer, ico, price } = await setup();

    await ico.connect(buyer).buyTokens(1, {
      value: price
    });

    await expect(
      ico.connect(owner).withdraw()
    ).to.changeEtherBalance(ethers, owner, price);

    expect(
      await ethers.provider.getBalance(await ico.getAddress())
    ).to.equal(0n);
  });
// Test 8: Zero token address

it("Should reject zero token address", async function () {

  const { ethers } = await network.create();

  await expect(
    ethers.deployContract("StudentICO", [
      ethers.ZeroAddress,
      ethers.parseEther("0.001")
    ])
  ).to.be.revertedWith("Invalid token address");

});

// Test 9: Invalid token contract

it("Should reject a non-contract token address", async function () {

  const { ethers } = await network.create();

  const [owner] = await ethers.getSigners();

  await expect(
    ethers.deployContract("StudentICO", [
      owner.address,
      ethers.parseEther("0.001")
    ])
  ).to.be.revertedWith("Token must be a contract");

});

// Test 10: Zero token price

it("Should reject zero token price", async function () {

  const { ethers } = await network.create();

  const token = await ethers.deployContract("StudentCoin");

  await expect(
    ethers.deployContract("StudentICO", [
      await token.getAddress(),
      0n
    ])
  ).to.be.revertedWith("Invalid token price");

});
});