import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("StudentCrowdfundingModule", (m) => {

  const tokenAddress =
    "0x96ef62B795723875Aed94Af55326572BAFfC7784";

  const crowdfunding = m.contract(
    "StudentCrowdfunding",
    [tokenAddress]
  );

  return { crowdfunding };

});