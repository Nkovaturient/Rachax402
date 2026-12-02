// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Test} from "forge-std/Test.sol";
import {AgentTreasuryGuard} from "../../src/AgentTreasuryGuard.sol";

/**
 * @title TargetSwapReceiver
 * @dev Concrete on-chain swap/deposit receiver used to verify guarded value and calldata forwarding.
 */
contract TargetSwapReceiver {
    error SwapExecutionReverted();

    uint256 public totalReceivedWei;
    uint256 public lastAmountOutMin;
    address public lastCaller;

    event SwapProcessed(address indexed caller, uint256 valueWei, uint256 amountOutMin);

    function swapExactHbarForTokens(
        uint256 amountOutMin
    ) external payable returns (uint256 settledOut) {
        totalReceivedWei += msg.value;
        lastAmountOutMin = amountOutMin;
        lastCaller = msg.sender;
        settledOut = msg.value + amountOutMin;
        emit SwapProcessed(msg.sender, msg.value, amountOutMin);
    }

    function failingRoute() external payable {
        revert SwapExecutionReverted();
    }
}

contract AgentTreasuryGuardTest is Test {
    AgentTreasuryGuard public guard;
    TargetSwapReceiver public routerTarget;

    address public owner;
    address public agentOperator;
    address public stranger;

    address internal constant SAUCERSWAP_V1 = 0x0000000000000000000000000000000000004b40;
    address internal constant SAUCERSWAP_V2 = 0x0000000000000000000000000000000000159398;
    address internal constant WHBAR = 0x0000000000000000000000000000000000003aD2;

    // Default policy limits:
    // - Approval threshold: 5 HBAR/ETH (autonomous ceiling before human approval required)
    // - Per-tx cap: 10 HBAR/ETH
    // - Daily spend cap: 20 HBAR/ETH
    // - Max slippage: 150 bps (1.50%)
    uint256 internal constant DEFAULT_MAX_TX_WEI = 10 ether;
    uint256 internal constant DEFAULT_DAILY_LIMIT_WEI = 20 ether;
    uint256 internal constant DEFAULT_APPROVAL_THRESHOLD_WEI = 5 ether;
    uint256 internal constant DEFAULT_MAX_SLIPPAGE_BPS = 150;

    event ActionApproved(
        address indexed operator,
        address indexed target,
        uint256 amountWei,
        uint256 slippageBps,
        string strategyTag
    );
    event ActionRejected(
        address indexed operator,
        address indexed target,
        uint256 amountWei,
        string reason,
        string strategyTag
    );
    event ActionExecuted(
        address indexed operator,
        address indexed target,
        uint256 valueWei,
        uint256 slippageBps,
        string strategyTag,
        bytes returnData
    );

    function setUp() public {
        owner = address(this);
        agentOperator = makeAddr("agentAOperator");
        stranger = makeAddr("stranger");

        vm.warp(1_735_689_600); // Deterministic UTC timestamp

        guard = new AgentTreasuryGuard(
            agentOperator,
            DEFAULT_MAX_TX_WEI,
            DEFAULT_DAILY_LIMIT_WEI,
            DEFAULT_APPROVAL_THRESHOLD_WEI,
            DEFAULT_MAX_SLIPPAGE_BPS
        );

        routerTarget = new TargetSwapReceiver();

        // Allowlist Hedera SaucerSwap V1/V2, WHBAR, and the concrete test receiver
        guard.setAllowedRouter(SAUCERSWAP_V1, true);
        guard.setAllowedRouter(SAUCERSWAP_V2, true);
        guard.setAllowedRouter(WHBAR, true);
        guard.setAllowedRouter(address(routerTarget), true);
    }

    // -------------------------------------------------------------------------
    // Core Guardrail Evaluation Tests
    // -------------------------------------------------------------------------

    function test_EvaluateAndRecordAction_AllowedWithinBounds() public {
        uint256 amount = 3 ether;
        uint256 slippage = 100; // 1.00%
        string memory tag = "SAUCERSWAP_V2_DCA_HBAR_USDC";

        vm.expectEmit(true, true, false, true, address(guard));
        emit ActionApproved(
            agentOperator,
            SAUCERSWAP_V2,
            amount,
            slippage,
            tag
        );

        vm.prank(agentOperator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            amount,
            slippage,
            tag
        );

        assertTrue(allowed);
        assertEq(reason, "APPROVED");
        assertEq(guard.dailySpentWei(), amount);
        assertEq(guard.getCurrentDaySpentWei(), amount);
        assertEq(
            guard.getRemainingDailyLimitWei(),
            DEFAULT_DAILY_LIMIT_WEI - amount
        );
        assertEq(guard.approvedActionsCount(), 1);
        assertEq(guard.rejectedActionsCount(), 0);
    }

    function test_EvaluateAndRecordAction_BlockedOverPerTxCap() public {
        uint256 amount = 12 ether; // > DEFAULT_MAX_TX_WEI (10 ether)
        uint256 slippage = 50;
        string memory tag = "REBALANCE_OVERSIZED";

        vm.expectEmit(true, true, false, true, address(guard));
        emit ActionRejected(
            agentOperator,
            SAUCERSWAP_V2,
            amount,
            "EXCEEDS_MAX_TX_CAP",
            tag
        );

        vm.prank(agentOperator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            amount,
            slippage,
            tag
        );

        assertFalse(allowed);
        assertEq(reason, "EXCEEDS_MAX_TX_CAP");
        assertEq(guard.dailySpentWei(), 0);
        assertEq(guard.approvedActionsCount(), 0);
        assertEq(guard.rejectedActionsCount(), 1);
    }

    function test_EvaluateAndRecordAction_BlockedOverApprovalThreshold() public {
        uint256 amount = 6 ether; // <= maxTx (10 ether), but > approvalThreshold (5 ether)
        uint256 slippage = 75;
        string memory tag = "TREASURY_SWAP_REQUIRES_SIGNER";

        vm.expectEmit(true, true, false, true, address(guard));
        emit ActionRejected(
            agentOperator,
            SAUCERSWAP_V1,
            amount,
            "EXCEEDS_APPROVAL_THRESHOLD",
            tag
        );

        vm.prank(agentOperator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V1,
            amount,
            slippage,
            tag
        );

        assertFalse(allowed);
        assertEq(reason, "EXCEEDS_APPROVAL_THRESHOLD");
        assertEq(guard.dailySpentWei(), 0);
        assertEq(guard.rejectedActionsCount(), 1);
    }

    function test_EvaluateAndRecordAction_BlockedOverDailyLimit_AndResetsNextDay() public {
        string memory tag = "DCA_TRANCHE";

        // 4 tranches of 5 ether = 20 ether (reaches daily limit of 20 ether)
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(agentOperator);
            (bool ok, string memory r) = guard.evaluateAndRecordAction(
                SAUCERSWAP_V2,
                5 ether,
                50,
                tag
            );
            assertTrue(ok);
            assertEq(r, "APPROVED");
        }

        assertEq(guard.getCurrentDaySpentWei(), 20 ether);
        assertEq(guard.getRemainingDailyLimitWei(), 0);

        // 5th tranche in the same 24h window exceeds daily limit
        vm.expectEmit(true, true, false, true, address(guard));
        emit ActionRejected(
            agentOperator,
            SAUCERSWAP_V2,
            1 ether,
            "EXCEEDS_DAILY_LIMIT",
            tag
        );

        vm.prank(agentOperator);
        (bool allowedFifth, string memory reasonFifth) = guard
            .evaluateAndRecordAction(
                SAUCERSWAP_V2,
                1 ether,
                50,
                tag
            );
        assertFalse(allowedFifth);
        assertEq(reasonFifth, "EXCEEDS_DAILY_LIMIT");
        assertEq(guard.rejectedActionsCount(), 1);

        // Advance time by 1 day -> daily counter resets cleanly
        vm.warp(block.timestamp + 1 days);
        assertEq(guard.getCurrentDaySpentWei(), 0);
        assertEq(guard.getRemainingDailyLimitWei(), DEFAULT_DAILY_LIMIT_WEI);

        vm.prank(agentOperator);
        (bool allowedNextDay, string memory reasonNextDay) = guard
            .evaluateAndRecordAction(
                SAUCERSWAP_V2,
                4 ether,
                50,
                tag
            );
        assertTrue(allowedNextDay);
        assertEq(reasonNextDay, "APPROVED");
        assertEq(guard.getCurrentDaySpentWei(), 4 ether);
    }

    function test_EvaluateAndRecordAction_BlockedNonAllowlistedRouter() public {
        address unverifiedRouter = makeAddr("unverifiedDexRouter");
        uint256 amount = 1 ether;
        string memory tag = "UNVERIFIED_ROUTER_ATTEMPT";

        vm.expectEmit(true, true, false, true, address(guard));
        emit ActionRejected(
            agentOperator,
            unverifiedRouter,
            amount,
            "ROUTER_NOT_ALLOWLISTED",
            tag
        );

        vm.prank(agentOperator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(
            unverifiedRouter,
            amount,
            50,
            tag
        );

        assertFalse(allowed);
        assertEq(reason, "ROUTER_NOT_ALLOWLISTED");
        assertEq(guard.rejectedActionsCount(), 1);
    }

    function test_EvaluateAndRecordAction_BlockedExcessiveSlippage() public {
        uint256 amount = 2 ether;
        uint256 excessiveSlippage = 300; // 3.00% > 1.50% max
        string memory tag = "HIGH_VOLATILITY_SWAP";

        vm.expectEmit(true, true, false, true, address(guard));
        emit ActionRejected(
            agentOperator,
            SAUCERSWAP_V2,
            amount,
            "SLIPPAGE_TOO_HIGH",
            tag
        );

        vm.prank(agentOperator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            amount,
            excessiveSlippage,
            tag
        );

        assertFalse(allowed);
        assertEq(reason, "SLIPPAGE_TOO_HIGH");
        assertEq(guard.rejectedActionsCount(), 1);
    }

    // -------------------------------------------------------------------------
    // executeGuarded End-to-End Forwarding & Revert Tests
    // -------------------------------------------------------------------------

    function test_ExecuteGuarded_ForwardsValueAndCalldataToTarget() public {
        uint256 swapValue = 2.5 ether;
        uint256 minOut = 250_000_000;
        uint256 slippage = 80;
        string memory tag = "EXEC_SAUCERSWAP_EXACT_HBAR";

        bytes memory callData = abi.encodeCall(
            TargetSwapReceiver.swapExactHbarForTokens,
            (minOut)
        );

        vm.deal(agentOperator, 5 ether);
        vm.prank(agentOperator);
        bytes memory ret = guard.executeGuarded{value: swapValue}(
            address(routerTarget),
            swapValue,
            slippage,
            callData,
            tag
        );

        uint256 settledOut = abi.decode(ret, (uint256));
        assertEq(settledOut, swapValue + minOut);
        assertEq(routerTarget.totalReceivedWei(), swapValue);
        assertEq(routerTarget.lastAmountOutMin(), minOut);
        assertEq(routerTarget.lastCaller(), address(guard));
        assertEq(guard.dailySpentWei(), swapValue);
        assertEq(guard.approvedActionsCount(), 1);
    }

    function test_ExecuteGuarded_RevertsOnPolicyViolation() public {
        uint256 excessiveValue = 8 ether; // > approvalThreshold (5 ether)
        bytes memory callData = abi.encodeCall(
            TargetSwapReceiver.swapExactHbarForTokens,
            (100)
        );

        vm.deal(agentOperator, 10 ether);
        vm.prank(agentOperator);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.PolicyViolation.selector,
                "EXCEEDS_APPROVAL_THRESHOLD",
                address(routerTarget),
                excessiveValue
            )
        );
        guard.executeGuarded{value: excessiveValue}(
            address(routerTarget),
            excessiveValue,
            50,
            callData,
            "OVERSIZED_GUARDED_CALL"
        );
    }

    function test_ExecuteGuarded_RevertsWhenTargetCallFails() public {
        bytes memory callData = abi.encodeCall(
            TargetSwapReceiver.failingRoute,
            ()
        );

        vm.deal(agentOperator, 2 ether);
        vm.prank(agentOperator);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.GuardedCallFailed.selector,
                address(routerTarget),
                abi.encodeWithSelector(
                    TargetSwapReceiver.SwapExecutionReverted.selector
                )
            )
        );
        guard.executeGuarded{value: 1 ether}(
            address(routerTarget),
            1 ether,
            50,
            callData,
            "FAILING_ROUTE"
        );
    }

    // -------------------------------------------------------------------------
    // Access Control, Ownership, Pause & Treasury Rescue Tests
    // -------------------------------------------------------------------------

    function test_AccessControl_RejectsUnauthorizedCaller() public {
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.NotAuthorizedOperator.selector,
                stranger
            )
        );
        guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            1 ether,
            50,
            "UNAUTHORIZED"
        );
    }

    function test_PauseAndUnpause_Enforced() public {
        guard.pause();
        assertTrue(guard.paused());

        vm.prank(agentOperator);
        vm.expectRevert(AgentTreasuryGuard.EnforcedPause.selector);
        guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            1 ether,
            50,
            "PAUSED"
        );

        guard.unpause();
        assertFalse(guard.paused());

        vm.prank(agentOperator);
        (bool allowed, ) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            1 ether,
            50,
            "UNPAUSED"
        );
        assertTrue(allowed);
    }

    function test_TwoStepOwnership_AndRescueHbar() public {
        address newOwner = makeAddr("newMultisigOwner");
        address recipient = makeAddr("treasuryRecipient");

        // Fund treasury guard
        vm.deal(address(this), 5 ether);
        (bool funded, ) = address(guard).call{value: 3 ether}("");
        assertTrue(funded);
        assertEq(address(guard).balance, 3 ether);

        // 2-step ownership transfer
        guard.transferOwnership(newOwner);
        assertEq(guard.pendingOwner(), newOwner);

        vm.prank(newOwner);
        guard.acceptOwnership();
        assertEq(guard.owner(), newOwner);
        assertEq(guard.pendingOwner(), address(0));

        // New owner rescues HBAR
        vm.prank(newOwner);
        guard.rescueHbar(recipient, 3 ether);
        assertEq(recipient.balance, 3 ether);
        assertEq(address(guard).balance, 0);
    }

    // -------------------------------------------------------------------------
    // Fuzz Tests
    // -------------------------------------------------------------------------

    function testFuzz_EvaluateAction_AmountAndSlippageBounds(
        uint256 amountWei,
        uint256 slippageBps
    ) public {
        amountWei = bound(amountWei, 0, 50 ether);
        slippageBps = bound(slippageBps, 0, 10_000);

        vm.prank(agentOperator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V2,
            amountWei,
            slippageBps,
            "FUZZ_EVAL"
        );

        if (slippageBps > DEFAULT_MAX_SLIPPAGE_BPS) {
            assertFalse(allowed);
            assertEq(reason, "SLIPPAGE_TOO_HIGH");
        } else if (amountWei > DEFAULT_MAX_TX_WEI) {
            assertFalse(allowed);
            assertEq(reason, "EXCEEDS_MAX_TX_CAP");
        } else if (amountWei > DEFAULT_APPROVAL_THRESHOLD_WEI) {
            assertFalse(allowed);
            assertEq(reason, "EXCEEDS_APPROVAL_THRESHOLD");
        } else {
            assertTrue(allowed);
            assertEq(reason, "APPROVED");
            assertEq(guard.dailySpentWei(), amountWei);
        }
    }

    function testFuzz_DailyRollover_ResetsCleanly(
        uint256 firstSpend,
        uint256 secondSpend,
        uint256 warpSeconds
    ) public {
        firstSpend = bound(firstSpend, 1 wei, DEFAULT_APPROVAL_THRESHOLD_WEI);
        secondSpend = bound(secondSpend, 1 wei, DEFAULT_APPROVAL_THRESHOLD_WEI);
        warpSeconds = bound(warpSeconds, 1 days, 365 days);

        vm.prank(agentOperator);
        (bool ok1, ) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V1,
            firstSpend,
            DEFAULT_MAX_SLIPPAGE_BPS,
            "DAY_1"
        );
        assertTrue(ok1);
        assertEq(guard.getCurrentDaySpentWei(), firstSpend);

        vm.warp(block.timestamp + warpSeconds);
        assertEq(guard.getCurrentDaySpentWei(), 0);

        vm.prank(agentOperator);
        (bool ok2, ) = guard.evaluateAndRecordAction(
            SAUCERSWAP_V1,
            secondSpend,
            DEFAULT_MAX_SLIPPAGE_BPS,
            "DAY_N"
        );
        assertTrue(ok2);
        assertEq(guard.getCurrentDaySpentWei(), secondSpend);
    }
}
