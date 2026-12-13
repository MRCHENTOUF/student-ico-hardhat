// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract StudentCrowdfunding is ReentrancyGuard {

    using SafeERC20 for IERC20;

    IERC20 public immutable token;

    uint256 public projectCount;

    // Project structure

    struct Project {
        uint256 id;
        address creator;
        string title;
        string description;
        uint256 goal;
        uint256 raised;
        uint256 deadline;
        bool claimed;
    }

    mapping(uint256 => Project) private projects;

    mapping(uint256 => mapping(address => uint256))
        private contributions;

    // Blockchain Events

    event ProjectCreated(
        uint256 indexed projectId,
        address indexed creator,
        string title,
        uint256 goal,
        uint256 deadline
    );

    event ProjectFunded(
        uint256 indexed projectId,
        address indexed contributor,
        uint256 amount
    );

    event FundsClaimed(
        uint256 indexed projectId,
        address indexed creator,
        uint256 amount
    );

    event Refunded(
        uint256 indexed projectId,
        address indexed contributor,
        uint256 amount
    );

    // Constructor

    constructor(address _tokenAddress) {

        require(
            _tokenAddress != address(0),
            "Invalid token address"
        );

        require(
            _tokenAddress.code.length > 0,
            "Token must be a contract"
        );

        token = IERC20(_tokenAddress);
    }

    // Check if project exists

    modifier projectExists(uint256 _projectId) {

        require(
            _projectId > 0 && _projectId <= projectCount,
            "Project does not exist"
        );

        _;
    }

    // 1. Create a project

    function createProject(
        string calldata _title,
        string calldata _description,
        uint256 _goal,
        uint256 _duration
    ) external {

        require(bytes(_title).length > 0, "Title is required");

        require(
            bytes(_description).length > 0,
            "Description is required"
        );

        require(_goal > 0, "Invalid funding goal");

        require(_duration > 0, "Invalid duration");

        projectCount++;

        uint256 deadline = block.timestamp + _duration;

        projects[projectCount] = Project({
            id: projectCount,
            creator: msg.sender,
            title: _title,
            description: _description,
            goal: _goal,
            raised: 0,
            deadline: deadline,
            claimed: false
        });

        emit ProjectCreated(
            projectCount,
            msg.sender,
            _title,
            _goal,
            deadline
        );
    }

    // 2. Fund a project

    function fundProject(
        uint256 _projectId,
        uint256 _amount
    ) external projectExists(_projectId) nonReentrant {

        Project storage project = projects[_projectId];

        require(
            block.timestamp < project.deadline,
            "Funding period ended"
        );

        require(_amount > 0, "Invalid amount");

        project.raised += _amount;

        contributions[_projectId][msg.sender] += _amount;

        token.safeTransferFrom(
            msg.sender,
            address(this),
            _amount
        );

        emit ProjectFunded(
            _projectId,
            msg.sender,
            _amount
        );
    }

    // 3. Claim funds after success

    function claimFunds(
        uint256 _projectId
    ) external projectExists(_projectId) nonReentrant {

        Project storage project = projects[_projectId];

        require(
            msg.sender == project.creator,
            "Only creator can claim funds"
        );

        require(
            block.timestamp >= project.deadline,
            "Funding period not ended"
        );

        require(
            project.raised >= project.goal,
            "Funding goal not reached"
        );

        require(!project.claimed, "Funds already claimed");

        project.claimed = true;

        token.safeTransfer(
            project.creator,
            project.raised
        );

        emit FundsClaimed(
            _projectId,
            project.creator,
            project.raised
        );
    }

    // 4. Refund if funding fails

    function refund(
        uint256 _projectId
    ) external projectExists(_projectId) nonReentrant {

        Project storage project = projects[_projectId];

        require(
            block.timestamp >= project.deadline,
            "Funding period not ended"
        );

        require(
            project.raised < project.goal,
            "Funding goal reached"
        );

        uint256 amount =
            contributions[_projectId][msg.sender];

        require(amount > 0, "No contribution to refund");

        contributions[_projectId][msg.sender] = 0;

        token.safeTransfer(msg.sender, amount);

        emit Refunded(
            _projectId,
            msg.sender,
            amount
        );
    }

    // 5. Read project information

    function getProject(
        uint256 _projectId
    ) external view projectExists(_projectId)
        returns (Project memory)
    {
        return projects[_projectId];
    }

    // 6. Read user contribution

    function getContribution(
        uint256 _projectId,
        address _contributor
    ) external view projectExists(_projectId)
        returns (uint256)
    {
        return contributions[_projectId][_contributor];
    }

    // 7. Get total projects

    function getProjectCount()
        external view returns (uint256)
    {
        return projectCount;
    }
}