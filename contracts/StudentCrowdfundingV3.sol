// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Milestone crowdfunding with contribution-weighted voting and refunds.
/// @dev V3 local candidate. Released amounts are gross, including platform fees. V2 remains unchanged.
contract StudentCrowdfundingV3 is ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;
    // 2% of gross milestone releases, never of contributions or refunds.
    uint256 public constant PLATFORM_FEE_BPS = 200;
    address public immutable feeRecipient;
    uint256 public totalPlatformFees;
    event PlatformFeePaid(uint256 indexed projectId, uint256 indexed milestoneId, address indexed recipient, uint256 amount);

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
    uint256 public constant VOTING_DURATION = 3 days;
    uint256 public constant QUORUM_BPS = 5_000;
    uint256 public constant SUBMISSION_DURATION = 14 days;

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

    // One independent voting session per milestone. All weights are STC base units.
    struct VotingSession {
        uint256 startsAt;
        uint256 endsAt;
        uint256 eligibleWeight;
        uint256 yesWeight;
        uint256 noWeight;
        bool finalized;
    }

    uint256 internal projectCount;
    mapping(uint256 => Project) internal projects;
    mapping(uint256 => Milestone[]) internal milestones;
    mapping(uint256 => mapping(address => uint256)) internal contributions;
    mapping(uint256 => mapping(uint256 => VotingSession)) internal votingSessions;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) internal voted;

    // The first deadline starts at funding close; later deadlines start at release.
    // Zero means the milestone is not yet eligible for submission.
    mapping(uint256 => mapping(uint256 => uint256)) internal submissionDeadlines;

    // Rejection or an expired submission cancels the project and freezes its refund pool.
    mapping(uint256 => bool) public isProjectCancelled;
    // Total original contribution weight consumed by cancellation refund claims.
    mapping(uint256 => uint256) public refundedContributionWeight;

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

    event VotingOpened(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        uint256 startsAt,
        uint256 endsAt,
        uint256 eligibleWeight
    );

    event VoteCast(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        address indexed voter,
        bool support,
        uint256 weight
    );

    event VoteFinalized(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        uint256 yesWeight,
        uint256 noWeight,
        uint256 quorumRequired,
        bool approved
    );

    event ProjectCancelled(uint256 indexed projectId, uint256 indexed milestoneId);

    event MilestoneTimedOut(
        uint256 indexed projectId,
        uint256 indexed milestoneId,
        uint256 submissionDeadline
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

    constructor(address tokenAddress, address platformWallet) {
        require(platformWallet != address(0) && platformWallet != address(this), "Invalid fee recipient");
        feeRecipient = platformWallet;
        require(tokenAddress != address(0), "Invalid token address");
        require(tokenAddress.code.length > 0, "Token is not a contract");
        token = IERC20(tokenAddress);
    }

    /// @notice Register a project with a fixed milestone allocation.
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

        submissionDeadlines[projectId][1] = deadline + SUBMISSION_DURATION;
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
    ///      A rejected vote cancels the project and enables residual refunds.
    function submitMilestone(
        uint256 projectId,
        uint256 milestoneId,
        string calldata proofURI
    ) external {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(msg.sender == project.creator, "Only project creator");
        require(!isProjectCancelled[projectId], "Project cancelled");
        require(block.timestamp >= project.deadline, "Funding still active");
        require(project.raised >= project.goal, "Funding goal not reached");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        require(bytes(proofURI).length > 0 && bytes(proofURI).length <= MAX_PROOF_BYTES, "Invalid proof length");

        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Pending, "Milestone not pending");

        // Milestones must be completed in order. Rejection cancels the project.
        if (milestoneId > 1) {
            require(
                milestones[projectId][milestoneId - 2].status == MilestoneStatus.Released,
                "Previous milestone not released"
            );
        }

        uint256 submissionDeadline = submissionDeadlines[projectId][milestoneId];
        require(submissionDeadline != 0 && block.timestamp < submissionDeadline, "Submission deadline passed");

        milestone.proofURI = proofURI;
        milestone.submittedAt = block.timestamp;
        milestone.status = MilestoneStatus.Submitted;

        emit MilestoneSubmitted(
            projectId, milestoneId, msg.sender, proofURI, milestone.submittedAt
        );

        // Funding is closed, so the eligible voting weight is fixed.
        // The creator's own contribution is excluded from the quorum denominator.
        // A zero eligible weight must never produce approval in finalization.
        uint256 eligibleWeight = project.raised - contributions[projectId][project.creator];
        uint256 endsAt = block.timestamp + VOTING_DURATION;
        votingSessions[projectId][milestoneId] = VotingSession({
            startsAt: block.timestamp,
            endsAt: endsAt,
            eligibleWeight: eligibleWeight,
            yesWeight: 0,
            noWeight: 0,
            finalized: false
        });
        emit VotingOpened(projectId, milestoneId, block.timestamp, endsAt, eligibleWeight);
    }

    /// @notice Cancel a successfully funded project if its next milestone was not
    ///         submitted before the deadline. Anyone can trigger cancellation.
    /// @dev A timely submitted milestone must instead follow the normal voting path.
    ///      An approved milestone can be released by anyone, regardless of elapsed time.
    function cancelExpiredMilestone(uint256 projectId, uint256 milestoneId) external {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(!isProjectCancelled[projectId], "Project cancelled");
        require(block.timestamp >= project.deadline, "Funding still active");
        require(project.raised >= project.goal, "Funding goal not reached");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Pending, "Milestone not pending");
        if (milestoneId > 1) {
            require(milestones[projectId][milestoneId - 2].status == MilestoneStatus.Released,
                "Previous milestone not released");
        }
        uint256 submissionDeadline = submissionDeadlines[projectId][milestoneId];
        require(submissionDeadline != 0 && block.timestamp >= submissionDeadline, "Submission still active");
        milestone.status = MilestoneStatus.Rejected;
        isProjectCancelled[projectId] = true;
        emit MilestoneTimedOut(projectId, milestoneId, submissionDeadline);
        emit ProjectCancelled(projectId, milestoneId);
    }

    /// @notice Scheduled proof deadline, or zero if a later milestone is not yet active.
    /// @dev Historical deadlines remain readable after submission, release or cancellation.
    function getSubmissionDeadline(uint256 projectId, uint256 milestoneId) external view returns (uint256) {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        return submissionDeadlines[projectId][milestoneId];
    }

    /// @notice Cast one contribution-weighted vote during an open voting session.
    /// @dev The funding window has ended, so contribution weights cannot increase.
    ///      Casting does not approve a milestone or move any tokens.
    function castVote(uint256 projectId, uint256 milestoneId, bool support) external {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        require(msg.sender != project.creator, "Creator cannot vote");
        require(!isProjectCancelled[projectId], "Project cancelled");

        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Submitted, "Milestone not submitted");
        VotingSession storage session = votingSessions[projectId][milestoneId];
        require(session.endsAt != 0 && block.timestamp >= session.startsAt, "Voting not open");
        require(!session.finalized, "Voting finalized");
        require(block.timestamp < session.endsAt, "Voting closed");
        require(!voted[projectId][milestoneId][msg.sender], "Already voted");

        uint256 weight = contributions[projectId][msg.sender];
        require(weight > 0, "No contribution");
        voted[projectId][milestoneId][msg.sender] = true;

        if (support) {
            session.yesWeight += weight;
        } else {
            session.noWeight += weight;
        }
        emit VoteCast(projectId, milestoneId, msg.sender, support, weight);
    }

    /// @notice Resolve a vote after its full voting period. Anyone may finalize.
    /// @dev Quorum is based on eligible contributions (excluding the creator).
    ///      A tie, zero eligible weight, or insufficient participation rejects.
    ///      No tokens move here: approved milestones require a separate release.
    function finalizeVote(uint256 projectId, uint256 milestoneId) external {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");

        VotingSession storage session = votingSessions[projectId][milestoneId];
        require(session.endsAt != 0, "Voting not open");
        require(!session.finalized, "Voting finalized");
        require(!isProjectCancelled[projectId], "Project cancelled");
        Milestone storage milestone = milestones[projectId][milestoneId - 1];
        require(milestone.status == MilestoneStatus.Submitted, "Milestone not submitted");
        require(block.timestamp >= session.endsAt, "Voting still active");

        uint256 participation = session.yesWeight + session.noWeight;
        // Round up to require at least 50%, even with an odd number of base units.
        uint256 quorumRequired = Math.mulDiv(
            session.eligibleWeight, QUORUM_BPS, BPS_DENOMINATOR, Math.Rounding.Ceil
        );
        bool approved = session.eligibleWeight > 0
            && participation >= quorumRequired
            && session.yesWeight > session.noWeight;

        session.finalized = true;
        milestone.status = approved ? MilestoneStatus.Approved : MilestoneStatus.Rejected;
        if (!approved) {
            isProjectCancelled[projectId] = true;
        }
        emit VoteFinalized(
            projectId, milestoneId, session.yesWeight, session.noWeight, quorumRequired, approved
        );
        if (!approved) {
            emit ProjectCancelled(projectId, milestoneId);
        }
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
    /// @dev Anyone can trigger an approved payout. In the production contract,
    ///      finalizeVote is the only path to Approved; the test harness is local only.
    function releaseMilestone(uint256 projectId, uint256 milestoneId) external nonReentrant {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(block.timestamp >= project.deadline, "Funding still active");
        require(project.raised >= project.goal, "Funding goal not reached");
        require(!isProjectCancelled[projectId], "Project cancelled");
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

        // Cumulative fee rounding ensures the final fee is exactly floor(gross * 2%).
        uint256 fee = Math.mulDiv(cumulativeAmount, PLATFORM_FEE_BPS, BPS_DENOMINATOR)
            - Math.mulDiv(project.released, PLATFORM_FEE_BPS, BPS_DENOMINATOR);
        uint256 net = amount - fee;
        totalPlatformFees += fee;
        // Update before transferring; prevents duplicate milestone releases.
        milestone.status = MilestoneStatus.Released;
        project.released = cumulativeAmount;
        if (milestoneId < milestones[projectId].length) {
            submissionDeadlines[projectId][milestoneId + 1] = block.timestamp + SUBMISSION_DURATION;
        }
        if (net > 0) {
            token.safeTransfer(project.creator, net);
        }
        if (fee > 0) {
            token.safeTransfer(feeRecipient, fee);
            emit PlatformFeePaid(projectId, milestoneId, feeRecipient, fee);
        }

        emit MilestoneReleased(projectId, milestoneId, project.creator, amount, project.released);
    }

    /// @notice Recover the original contribution after failed funding, or a
    ///         proportional share of unreleased funds after project cancellation.
    /// @dev Pull refunds. Each contribution is consumed once, including zero-value
    ///      rounded refunds. No iteration or third-party claim is required.
    function refund(uint256 projectId) external nonReentrant {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        require(block.timestamp >= project.deadline, "Funding still active");
        bool cancelled = isProjectCancelled[projectId];
        require(project.raised < project.goal || cancelled, "Funding successful");

        uint256 weight = contributions[projectId][msg.sender];
        require(weight > 0, "No contribution to refund");
        uint256 amount = weight;
        if (cancelled) {
            amount = _cancelledRefundAmount(projectId, project, weight);
            refundedContributionWeight[projectId] += weight;
        }

        // Effects before interactions. Historical raised and released are unchanged.
        contributions[projectId][msg.sender] = 0;
        project.refunded += amount;
        if (amount > 0) {
            token.safeTransfer(msg.sender, amount);
        }
        emit ContributionRefunded(projectId, msg.sender, amount);
    }

    /// @dev Cumulative floor allocation. Every claim receives either floor or ceil
    ///      of its exact proportional share (difference at most one base unit).
    ///      When every contributor claims, the entire frozen pool is distributed.
    ///      Claim order can affect rounding by one base unit, not the pool total.
    function _cancelledRefundAmount(
        uint256 projectId,
        Project storage project,
        uint256 weight
    ) internal view returns (uint256) {
        uint256 pool = project.raised - project.released;
        uint256 cumulativeWeight = refundedContributionWeight[projectId] + weight;
        uint256 cumulativeAmount = Math.mulDiv(pool, cumulativeWeight, project.raised);
        return cumulativeAmount - project.refunded;
    }

    /// @notice Preview the refund at current state. A cancellation refund may
    ///         change by one base unit if another contributor claims first.
    /// @dev A zero preview may still be a valid cancellation claim due to rounding.
    function getRefundableAmount(uint256 projectId, address contributor)
        external view returns (uint256)
    {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        Project storage project = projects[projectId];
        uint256 weight = contributions[projectId][contributor];
        if (block.timestamp < project.deadline || weight == 0) return 0;
        if (isProjectCancelled[projectId]) {
            return _cancelledRefundAmount(projectId, project, weight);
        }
        if (project.raised < project.goal) return weight;
        return 0;
    }

    /// @notice Current recorded contribution (zero after claiming either refund).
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

    /// @notice Read voting data. Before submission, the session fields are zero.
    function getVotingSession(uint256 projectId, uint256 milestoneId)
        external view returns (VotingSession memory)
    {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        return votingSessions[projectId][milestoneId];
    }

    /// @notice Whether this address has cast a vote for this milestone.
    function hasVoted(uint256 projectId, uint256 milestoneId, address voter)
        external view returns (bool)
    {
        require(projectId > 0 && projectId <= projectCount, "Project not found");
        require(milestoneId > 0 && milestoneId <= milestones[projectId].length, "Milestone not found");
        return voted[projectId][milestoneId][voter];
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
