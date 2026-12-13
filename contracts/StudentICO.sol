// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract StudentICO {

    IERC20 public token;

    address public owner;

    uint256 public tokenPrice;

    uint256 public tokensSold;

    constructor(
        address _tokenAddress,
        uint256 _tokenPrice
    ) {
        require(
            _tokenAddress != address(0),
            "Invalid token address"
        );

        require(
            _tokenAddress.code.length > 0,
            "Token must be a contract"
        );

        require(
            _tokenPrice > 0,
            "Invalid token price"
        );

        token = IERC20(_tokenAddress);
        tokenPrice = _tokenPrice;
        owner = msg.sender;
    }

    function buyTokens(uint256 _amount) public payable {

        require(
            _amount > 0,
            "Amount must be greater than zero"
        );

        uint256 cost = _amount * tokenPrice;

        require(
            msg.value == cost,
            "Incorrect ETH amount"
        );

        uint256 tokenAmount = _amount * 10 ** 18;

        require(
            token.balanceOf(address(this)) >= tokenAmount,
            "Not enough tokens in ICO"
        );

        tokensSold += _amount;

        bool success = token.transfer(
            msg.sender,
            tokenAmount
        );

        require(success, "Token transfer failed");
    }

    function withdraw() public {

        require(
            msg.sender == owner,
            "Only owner can withdraw"
        );

        (bool success, ) = payable(owner).call{
            value: address(this).balance
        }("");

        require(success, "ETH transfer failed");
    }
}