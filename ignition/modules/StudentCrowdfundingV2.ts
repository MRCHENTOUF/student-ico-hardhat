import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

// Existing StudentCoin on Sepolia. This module does not deploy another token.
export default buildModule("StudentCrowdfundingV2Module", (m) => {
  const tokenAddress = m.getParameter(
    "tokenAddress",
    "0x96ef62b795723875aed94af55326572baffc7784",
  );
  const crowdfunding = m.contract("StudentCrowdfundingV2", [tokenAddress]);
  return { crowdfunding };
});
