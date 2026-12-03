// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {AgentTreasuryGuard} from "../../src/AgentTreasuryGuard.sol";

/// Minimal token book. On Hedera the Guard reads `balanceOf` through an HTS token's ERC-20 facade; this stands in.
contract MockToken {
    mapping(address => uint256) public balanceOf;

    function mint(address to, uint256 amount) external {
        balanceOf[to] += amount;
    }
}

/// A SaucerSwap-V1-shaped router that pays `amountIn * num / den` of `tokenOut` and can misbehave on demand.
/// The default rate is the live testnet price: 1 HBAR (1e8 tinybars) -> 2.519031 USDC (6 decimals).
contract MockRouterV1 {
    enum Mode {
        Honest,
        ShortChange, // quotes honestly, delivers half
        SwapReverts, // quotes honestly, the swap reverts
        QuoteReverts, // getAmountsOut reverts (no pair)
        EmptyQuote, // getAmountsOut returns []
        WrongLengthQuote, // getAmountsOut returns one entry too many
        ZeroQuote, // getAmountsOut says 0
        Reenter // calls back into the Guard during the swap
    }

    error SwapReverted();
    error QuoteReverted();
    error InsufficientOutputAmount();
    error Expired();

    MockToken public immutable tokenOut;
    uint256 public num = 2_519_031;
    uint256 public den = 1e8;
    Mode public mode;
    address public guard;

    address public lastTo;
    uint256 public lastValue;
    uint256 public lastDeadline;
    uint256 public lastAmountOutMin;
    uint256 public swapCalls;

    constructor(MockToken tokenOut_) {
        tokenOut = tokenOut_;
    }

    function setMode(Mode m) external {
        mode = m;
    }

    function setGuard(address g) external {
        guard = g;
    }

    function setRate(uint256 n, uint256 d) external {
        num = n;
        den = d;
    }

    function quote(uint256 amountIn) public view returns (uint256) {
        return (amountIn * num) / den;
    }

    function getAmountsOut(uint256 amountIn, address[] calldata path)
        external
        view
        returns (uint256[] memory amounts)
    {
        if (mode == Mode.QuoteReverts) revert QuoteReverted();
        if (mode == Mode.EmptyQuote) return new uint256[](0);

        uint256 n = mode == Mode.WrongLengthQuote ? path.length + 1 : path.length;
        amounts = new uint256[](n);
        amounts[0] = amountIn;
        for (uint256 i = 1; i < n; ++i) {
            amounts[i] = mode == Mode.ZeroQuote ? 0 : quote(amountIn);
        }
    }

    function swapExactETHForTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable returns (uint256[] memory amounts) {
        if (mode == Mode.SwapReverts) revert SwapReverted();
        if (deadline < block.timestamp) revert Expired();

        lastTo = to;
        lastValue = msg.value;
        lastDeadline = deadline;
        lastAmountOutMin = amountOutMin;
        swapCalls += 1;

        uint256 out = quote(msg.value);
        if (out < amountOutMin) revert InsufficientOutputAmount();

        if (mode == Mode.Reenter) {
            (bool ok, bytes memory ret) = guard.call(
                abi.encodeCall(
                    AgentTreasuryGuard.swapExactHbarForTokens,
                    (address(this), path, msg.value, amountOutMin, "reenter")
                )
            );
            if (!ok) {
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
        }

        tokenOut.mint(to, mode == Mode.ShortChange ? out / 2 : out);

        amounts = new uint256[](path.length);
        amounts[0] = msg.value;
        amounts[path.length - 1] = out;
    }

    /// Starts a swap from this contract, so a test can make the router the Guard's operator and re-enter it.
    function attack(address[] calldata path, uint256 hbarIn, uint256 amountOutMin) external {
        AgentTreasuryGuard(payable(guard)).swapExactHbarForTokens(address(this), path, hbarIn, amountOutMin, "outer");
    }
}
