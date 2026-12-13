// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Development scaffold. Intentionally abstract and not deployable.
/// @dev Voting, cancellation and residual refunds are not implemented yet.
///      Do not deploy a concrete implementation until those paths are tested.
abstract contract StudentCrowdfundingV2 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;

    struct Project {
        uint256 id;
        address creator;
        string title;
        string description;
        uint256 goal;
        uint256 raised;
        uint256 deadline;
        uint256 released;
        uint256 refunded;
    }

    // 100% = 10,000 basis points. This avoids decimal percentages.
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant MAX_MILESTONES = 20;
    uint256 public constant MAX_PROOF_BYTES = 512;

    enum MilestoneStatus {
        Pending,
        Submitted,
        Approved,
        Rejected,
        Released
    }

    struct MilestoneInput {
        string title;
        uint256 shareBps;
    }

    struct Milestone {
        uint256 id;
        string title;
        uint256 shareBps;
        MilestoneStatus status;
        string proofURI;
        uint256 submittedAt;
    }

    uint256 internal projectCount;
    mapping(uint256 => Project) internal projects;
    mapping(uint256 => Milestone[]) internal milestones;
    mapping(uint256 => mapping(address => uint256)) internal contributions;

    event ProjectCreated(
        uint256 indexed projectId,
        address indexed creator,
        uint256 goal,
        uint256 deadline
    );

    event MilestoneCreated(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        string title,
        uint256 shareBps
    );

    event MilestoneSubmitted(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        address indexed creator,
        string proofURI,
        uint256 submittedAt
    );

    event ProjectFunded(
        uint256 indexed projectId,
        address indexed contributor,
        uint256 amount,
        uint256 totalRaised
    );

    event MilestoneReleased(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        address indexed creator,
        uint256 amount,
        uint256 totalReleased
    );

    event ContributionRefunded(
        uint256 indexed projectId,
        address indexed contributor,
        uint256 amount
    );

    constructor(address tokenAddress) {
        require(tokenAddress != address(0), "Invalid token address");
        token = IERC20(tokenAddress);
    }

    /// @notice Register a project with a fixed milestone allocation.
    /// @dev This scaffold remains abstract until escrow and voting are implemented.
    /// @param goal Funding goal in the token's smallest units (18 decimals for STC).
    /// @param durationSeconds Funding duration expressed in seconds.
    function createProject(
        string calldata title,
        string calldata description,
        uint256 goal,
        uint256 durationSeconds,
        MilestoneInput[] calldata plan
    ) external returns (uint256 projectId) {
        require(bytes(title).length > 0, "Title required");
        require(bytes(description).length > 0, "Description required");
        require(goal > 0, "Invalid funding goal");
        require(durationSeconds > 0, "Invalid funding duration");

        _validateMilestonePlan(plan);

        projectId = ++projectCount;
        uint256 deadline = block.timestamp + durationSeconds;

        projects[projectId] = Project({
            id: projectId,
            creator: msg.sender,
            title: title,
            description: description,
            goal: goal,
            raised: 0,
            deadline: deadline,
            released: 0,
            refunded: 0
        });

        emit ProjectCreated(projectId, msg.sender, goal, deadline);

        for (uint256 i = 0; i < plan.length; ++i) {
            uint256 milestoneId = i + 1;
            milestones[projectId].push(Milestone({
                id: milestoneId,
                title: plan[i].title,
                shareBps: plan[i].shareBps,
                status: MilestoneStatus.Pending,
                proofURI: "",
                submittedAt: 0
            }));
            emit MilestoneCreated(
                projectId, milestoneId, plan[i].title, plan[i].shareBps
            );
        }
    }

    function _validateMilestonePlan(MilestoneInput[] calldata plan) internal pure {
        require(plan.length > 0 && plan.length <= MAX_MILESTONES, "Invalid milestone count");
        uint256 totalBps;
        for (uint256 i = 0; i < plan.length; ++i) {
            require(bytes(plan[i].title).length > 0, "Milestone title required");
            require(plan[i].shareBps > 0 && plan[i].shareBps <= BPS_DENOMINATOR, "Invalid milestone share");
            totalBps += plan[i].shareBps;
        }
        require(totalBps == BPS_DENOMINATOR, "Milestone shares must total 100%");
    }

    /// @notice Submit a reference to evidence for the next milestone.
    /// @dev Evidence is not verified by this function. No tokens are released.
    ///      A later voting and cancellation policy must handle rejected submissions.
    function submitMilestone(
        uint256 projectId,
        uint256 milestoneId,
        string calldata proofURI
    ) external {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(msg.sender == project.creator, "Only project creator");
        require(block.timestamp >= project.deadline, "Funding still active");
        require(project.raised >= project.goal, "Funding goal not reached");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        require(bytes(proofURI).length > 0 && bytes(proofURI).length <= MAX_PROOF_BYTES, "Invalid proof length");

        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Pending, "Milestone not pending");

        // Milestones must be completed in order. A rejected milestone cannot
        // be skipped; its resolution will be defined in the voting policy.
        if (milestoneId > 1) {
            require(
                milestones[projectId][milestoneId - 2].status == MilestoneStatus.Released,
                "Previous milestone not released"
            );
        }

        milestone.proofURI = proofURI;
        milestone.submittedAt = block.timestamp;
        milestone.status = MilestoneStatus.Submitted;

        emit MilestoneSubmitted(
            projectId, milestoneId, msg.sender, proofURI, milestone.submittedAt
        );
    }

    /// @notice Contribute STC while the funding window is open.
    /// @dev Supports the existing standard, non-rebasing STC token.
    ///      Overfunding is allowed; allocations use final actual funds raised.
    function fundProject(uint256 projectId, uint256 amount) external nonReentrant {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(block.timestamp < project.deadline, "Funding closed");
        require(amount > 0, "Invalid amount");

        // Effects before token interaction; any failed transfer reverts all changes.
        project.raised += amount;
        contributions[projectId][msg.sender] += amount;

        uint256 balanceBefore = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        require(token.balanceOf(address(this)) - balanceBefore == amount, "Unexpected token amount");

        emit ProjectFunded(projectId, msg.sender, amount, project.raised);
    }

    /// @notice Release only an approved milestone, always to the project creator.
    /// @dev Anyone can trigger an approved payout. No approval path exists yet;
    ///      the future voting logic must be the only way to set Approved.
    function releaseMilestone(uint256 projectId, uint256 milestoneId) external nonReentrant {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(block.timestamp >= project.deadline, "Funding still active");
        require(project.raised >= project.goal, "Funding goal not reached");
        require(project.refunded == 0, "Project already refunded");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");

        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Approved, "Milestone not approved");
        if (milestoneId > 1) {
            require(
                milestones[projectId][milestoneId - 2].status == MilestoneStatus.Released,
                "Previous milestone not released"
            );
        }

        // Cumulative rounding: the last milestone receives any rounding remainder.
        uint256 cumulativeBps;
        for (uint256 i = 0; i < milestoneId; ++i) {
            cumulativeBps += milestones[projectId][i].shareBps;
        }
        uint256 cumulativeAmount = Math.mulDiv(project.raised, cumulativeBps, BPS_DENOMINATOR);
        uint256 amount = cumulativeAmount - project.released;

        // Update before transferring; prevents duplicate milestone releases.
        milestone.status = MilestoneStatus.Released;
        project.released = cumulativeAmount;
        if (amount > 0) {
            token.safeTransfer(project.creator, amount);
        }

        emit MilestoneReleased(projectId, milestoneId, project.creator, amount, project.released);
    }

    /// @notice Recover one's contribution if the funding goal was not reached.
    /// @dev Pull refund; no iteration over contributors. Cancellation refunds
    ///      for successfully funded projects are reserved for the voting phase.
    function refund(uint256 projectId) external nonReentrant {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(block.timestamp >= project.deadline, "Funding still active");
        require(project.raised < project.goal, "Funding successful");

        uint256 amount = contributions[projectId][msg.sender];
        require(amount > 0, "No contribution to refund");

        contributions[projectId][msg.sender] = 0;
        project.refunded += amount;
        token.safeTransfer(msg.sender, amount);

        emit ContributionRefunded(projectId, msg.sender, amount);
    }

    /// @notice Current recorded contribution (zero after a failed-project refund).
    function getContribution(uint256 projectId, address contributor) external view returns (uint256) {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        return contributions[projectId][contributor];
    }

    /// @notice STC still reserved for this project, excluding released and refunded funds.
    function getRemainingFunds(uint256 projectId) external view returns (uint256) {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        return project.raised - project.released - project.refunded;
    }

    function getMilestoneCount(uint256 projectId) external view returns (uint256) {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        return milestones[projectId].length;
    }

    function getMilestone(uint256 projectId, uint256 milestoneId)
        external view returns (Milestone memory)
    {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        return milestones[projectId][milestoneId - 1];
    }

    function getMilestones(uint256 projectId) external view returns (Milestone[] memory) {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        return milestones[projectId];
    }

    function getProjectCount() external view returns (uint256) {
        return projectCount;
    }

    function getProject(uint256 projectId) external view returns (Project memory) {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        return projects[projectId];
    }
}
