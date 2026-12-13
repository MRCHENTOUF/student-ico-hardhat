// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {StudentCrowdfundingV2} from "../StudentCrowdfundingV2.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Local testing only. Never deploy or use with real funds.
contract StudentCrowdfundingV2Harness is StudentCrowdfundingV2 {
    address private immutable tester;

    constructor(address tokenAddress) StudentCrowdfundingV2(tokenAddress) {
        require(block.chainid == 31337, "Local tests only");
        tester = msg.sender;
    }

    // Simulates the outcome of a successful vote; NOT a production approval mechanism.
    function approveMilestoneForTest(uint256 projectId, uint256 milestoneId) external {
        require(msg.sender == tester, "Only test controller");
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Submitted, "Milestone not submitted");
        milestone.status = MilestoneStatus.Approved;
    }
}

/// @notice A standard ERC-20 with the same decimals as STC, solely for local tests.
contract EscrowTestToken is ERC20 {
    constructor() ERC20("Escrow Test Token", "TEST") {
        require(block.chainid == 31337, "Local tests only");
        _mint(msg.sender, 1_000_000 ether);
    }
}
