// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Test} from "forge-std/Test.sol";
import {AgentTreasuryGuard} from "../../src/AgentTreasuryGuard.sol";
import {MockToken, MockRouterV1} from "../mock/MockSwap.sol";

/// Amounts are TINYBARS (1 HBAR = 1e8), the unit the Hedera EVM uses for msg.value and balances.
contract AgentTreasuryGuardTest is Test {
    uint256 internal constant HBAR = 1e8;
    uint256 internal constant MAX_TX = 10 * HBAR; // per swap
    uint256 internal constant DAILY = 20 * HBAR; // per UTC day
    uint256 internal constant THRESHOLD = 5 * HBAR; // above this the owner must approve
    uint256 internal constant MAX_SLIPPAGE_BPS = 150; // 1.50%
    uint256 internal constant TREASURY = 100 * HBAR;
    address internal constant WHBAR = 0x0000000000000000000000000000000000003aD2;

    AgentTreasuryGuard internal guard;
    MockRouterV1 internal router;
    MockToken internal usdc;

    address internal owner; // this contract
    address internal operator;
    address internal recipient;
    address internal stranger;

    function setUp() public {
        owner = address(this);
        operator = makeAddr("agentOperator");
        recipient = makeAddr("treasuryRecipient");
        stranger = makeAddr("stranger");

        vm.warp(1_735_689_600); // deterministic UTC timestamp

        guard = new AgentTreasuryGuard(operator, MAX_TX, DAILY, THRESHOLD, MAX_SLIPPAGE_BPS);
        usdc = new MockToken();
        router = new MockRouterV1(usdc);

        guard.setAllowedRouter(address(router), true);
        guard.setAllowedToken(WHBAR, true);
        guard.setAllowedToken(address(usdc), true);
        guard.setSwapRecipient(recipient);
        vm.deal(address(guard), TREASURY);
    }

    // ---------------------------------------------------------------------------------------------
    // helpers
    // ---------------------------------------------------------------------------------------------

    function _path() internal view returns (address[] memory p) {
        p = new address[](2);
        p[0] = WHBAR;
        p[1] = address(usdc);
    }

    /// The slippage floor, computed independently of the contract: ceil(quote * (1 - maxSlippage)).
    function _floor(uint256 hbarIn) internal view returns (uint256) {
        return (router.quote(hbarIn) * (10_000 - MAX_SLIPPAGE_BPS) + 9_999) / 10_000;
    }

    function _implied(uint256 quote, uint256 minOut) internal pure returns (uint256) {
        return quote > minOut ? ((quote - minOut) * 10_000) / quote : 0;
    }

    function _swapAs(address caller, address[] memory p, uint256 hbarIn, uint256 minOut) internal returns (uint256) {
        vm.prank(caller);
        return guard.swapExactHbarForTokens(address(router), p, hbarIn, minOut, "TEST");
    }

    function _swap(uint256 hbarIn, uint256 minOut) internal returns (uint256) {
        return _swapAs(operator, _path(), hbarIn, minOut);
    }

    function _expectViolation(string memory reason, uint256 hbarIn) internal {
        vm.expectRevert(
            abi.encodeWithSelector(AgentTreasuryGuard.PolicyViolation.selector, reason, address(router), hbarIn)
        );
    }

    function _approve(uint256 hbarIn) internal returns (bytes32 h) {
        h = guard.hashSwap(address(router), _path(), hbarIn);
        guard.approveSwap(address(router), _path(), hbarIn, block.timestamp + 1 hours);
    }

    // ---------------------------------------------------------------------------------------------
    // swapExactHbarForTokens: the enforced path
    // ---------------------------------------------------------------------------------------------

    function test_Swap_DeliversToTheRecipientAndSpendsTheTreasury() public {
        uint256 hbarIn = 2 * HBAR;
        uint256 quote = router.quote(hbarIn);
        uint256 minOut = _floor(hbarIn);

        vm.expectEmit(true, true, true, true, address(guard));
        emit AgentTreasuryGuard.SwapExecuted(
            operator, address(router), address(usdc), hbarIn, quote, quote, _implied(quote, minOut), "DCA"
        );
        vm.prank(operator);
        uint256 out = guard.swapExactHbarForTokens(address(router), _path(), hbarIn, minOut, "DCA");

        assertEq(out, quote);
        assertEq(usdc.balanceOf(recipient), quote, "tokens go to the owner-set recipient");
        assertEq(usdc.balanceOf(operator), 0, "never to the operator");
        assertEq(usdc.balanceOf(address(guard)), 0, "the Guard never holds tokens");
        assertEq(address(guard).balance, TREASURY - hbarIn);
        assertEq(address(router).balance, hbarIn);

        // What the router actually saw: the Guard built this call, not the operator.
        assertEq(router.lastTo(), recipient);
        assertEq(router.lastValue(), hbarIn);
        assertEq(router.lastDeadline(), block.timestamp);
        assertEq(router.lastAmountOutMin(), minOut);

        assertEq(guard.dailySpentWei(), hbarIn);
        assertEq(guard.approvedActionsCount(), 1);
    }

    function test_Swap_OnlyTheOwnerCanChooseTheRecipient() public {
        address newRecipient = makeAddr("newRecipient");

        vm.prank(operator);
        vm.expectRevert(AgentTreasuryGuard.NotOwner.selector);
        guard.setSwapRecipient(newRecipient);

        guard.setSwapRecipient(newRecipient);
        uint256 hbarIn = HBAR;
        uint256 out = _swap(hbarIn, _floor(hbarIn));
        assertEq(usdc.balanceOf(newRecipient), out);
        assertEq(usdc.balanceOf(recipient), 0);
        assertEq(router.lastTo(), newRecipient);
    }

    function test_Swap_SlippageFloorIsExact() public {
        uint256 hbarIn = 3 * HBAR;
        uint256 floor = _floor(hbarIn);

        _expectViolation("SLIPPAGE_TOO_HIGH", hbarIn);
        _swap(hbarIn, floor - 1);

        _expectViolation("SLIPPAGE_TOO_HIGH", hbarIn);
        _swap(hbarIn, 0); // the lax floor an unbound slippage claim used to allow

        uint256 out = _swap(hbarIn, floor);
        assertGe(out, floor);
    }

    function test_Swap_RejectsAMinimumThatIsAboveTheQuote() public {
        uint256 hbarIn = 2 * HBAR;
        uint256 tooHigh = router.quote(hbarIn) + 1;
        _expectViolation("MIN_OUT_ABOVE_QUOTE", hbarIn);
        _swap(hbarIn, tooHigh);
    }

    function test_Swap_ReportsImpliedSlippageInThePreviewAndTheEvent() public {
        uint256 hbarIn = 4 * HBAR;
        uint256 quote = router.quote(hbarIn);
        uint256 minOut = (quote * 9_900) / 10_000; // about 1.00% below the quote, inside the 1.50% cap
        uint256 expectedBps = _implied(quote, minOut);
        assertGt(expectedBps, 0);

        (bool ok, string memory reason, uint256 q, uint256 bps, bytes32 h) =
            guard.previewSwap(address(router), _path(), hbarIn, minOut);
        assertTrue(ok);
        assertEq(reason, "APPROVED");
        assertEq(q, quote);
        assertEq(bps, expectedBps);
        assertEq(h, guard.hashSwap(address(router), _path(), hbarIn));

        vm.expectEmit(true, true, false, true, address(guard));
        emit AgentTreasuryGuard.ActionApproved(operator, address(router), hbarIn, expectedBps, "TEST");
        _swap(hbarIn, minOut);
    }

    function test_Swap_RevertsWhenTheRouterDeliversLessThanItPromised() public {
        router.setMode(MockRouterV1.Mode.ShortChange);
        uint256 hbarIn = 2 * HBAR;
        uint256 minOut = _floor(hbarIn);

        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.InsufficientOutput.selector, router.quote(hbarIn) / 2, minOut
            )
        );
        _swap(hbarIn, minOut);

        assertEq(guard.dailySpentWei(), 0, "the revert unwound the accounting");
        assertEq(address(guard).balance, TREASURY);
    }

    function test_Swap_RevertsWhenTheRouterSwapReverts() public {
        router.setMode(MockRouterV1.Mode.SwapReverts);
        uint256 hbarIn = 2 * HBAR;
        uint256 minOut = _floor(hbarIn);

        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.SwapFailed.selector,
                address(router),
                abi.encodeWithSelector(MockRouterV1.SwapReverted.selector)
            )
        );
        _swap(hbarIn, minOut);
        assertEq(address(guard).balance, TREASURY);
    }

    function test_Swap_RejectsWhenTheRouterCannotQuote() public {
        uint256 hbarIn = 2 * HBAR;
        uint256 minOut = _floor(hbarIn);
        MockRouterV1.Mode[4] memory broken = [
            MockRouterV1.Mode.QuoteReverts,
            MockRouterV1.Mode.EmptyQuote,
            MockRouterV1.Mode.WrongLengthQuote,
            MockRouterV1.Mode.ZeroQuote
        ];
        for (uint256 i; i < broken.length; ++i) {
            router.setMode(broken[i]);
            _expectViolation("NO_QUOTE", hbarIn);
            _swap(hbarIn, minOut);
        }
        assertEq(router.swapCalls(), 0, "never reached the swap");
    }

    function test_Swap_RejectsRoutersAndTokensOffTheAllowlists() public {
        uint256 hbarIn = 2 * HBAR;
        uint256 minOut = _floor(hbarIn);
        address unknown = makeAddr("unlistedToken");

        // a token that is not allowlisted, anywhere in the path
        address[] memory a = new address[](2);
        a[0] = WHBAR;
        a[1] = unknown;
        _expectViolation("TOKEN_NOT_ALLOWLISTED", hbarIn);
        _swapAs(operator, a, hbarIn, minOut);

        address[] memory b = new address[](3);
        b[0] = WHBAR;
        b[1] = unknown;
        b[2] = address(usdc);
        _expectViolation("TOKEN_NOT_ALLOWLISTED", hbarIn);
        _swapAs(operator, b, hbarIn, minOut);

        // path length 1 and 5
        address[] memory one = new address[](1);
        one[0] = address(usdc);
        _expectViolation("INVALID_PATH", hbarIn);
        _swapAs(operator, one, hbarIn, minOut);

        address[] memory five = new address[](5);
        for (uint256 i; i < 5; ++i) five[i] = address(usdc);
        _expectViolation("INVALID_PATH", hbarIn);
        _swapAs(operator, five, hbarIn, minOut);

        // zero amount
        _expectViolation("ZERO_AMOUNT", 0);
        _swap(0, 0);

        // a router that is not allowlisted
        guard.setAllowedRouter(address(router), false);
        _expectViolation("ROUTER_NOT_ALLOWLISTED", hbarIn);
        _swap(hbarIn, minOut);
    }

    /// Gap closed: WHBAR and USDC used to be allowlisted as call targets, so with value 0 the operator could
    /// call `approve` or `transfer` on them. The Guard now only ever sends two calls it encodes itself.
    function test_Swap_AnAllowlistedTokenCannotBeCalledAsARouter() public {
        guard.setAllowedRouter(address(usdc), true); // even if the owner makes this mistake
        usdc.mint(address(guard), 1_000_000);

        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.PolicyViolation.selector, "NO_QUOTE", address(usdc), 2 * HBAR
            )
        );
        vm.prank(operator);
        guard.swapExactHbarForTokens(address(usdc), _path(), 2 * HBAR, 1, "TOKEN_AS_ROUTER");

        assertEq(usdc.balanceOf(address(guard)), 1_000_000, "nothing moved");
    }

    function test_Swap_OnlyTheOperatorCanTradeNotTheOwnerOrAStranger() public {
        uint256 hbarIn = HBAR;
        uint256 minOut = _floor(hbarIn);
        address[] memory p = _path();

        vm.expectRevert(abi.encodeWithSelector(AgentTreasuryGuard.NotAuthorizedOperator.selector, owner));
        guard.swapExactHbarForTokens(address(router), p, hbarIn, minOut, "OWNER");

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(AgentTreasuryGuard.NotAuthorizedOperator.selector, stranger));
        guard.swapExactHbarForTokens(address(router), p, hbarIn, minOut, "STRANGER");

        // The ledger path is operator-only too.
        vm.expectRevert(abi.encodeWithSelector(AgentTreasuryGuard.NotAuthorizedOperator.selector, owner));
        guard.evaluateAndRecordAction(address(router), hbarIn, 50, "OWNER");
    }

    function test_Swap_RevertsWhilePaused() public {
        guard.pause();
        uint256 hbarIn = HBAR;
        uint256 minOut = _floor(hbarIn);

        (bool ok, string memory reason,,,) = guard.previewSwap(address(router), _path(), hbarIn, minOut);
        assertFalse(ok);
        assertEq(reason, "PAUSED");

        vm.expectRevert(AgentTreasuryGuard.EnforcedPause.selector);
        _swap(hbarIn, minOut);

        guard.unpause();
        _swap(hbarIn, minOut);
    }

    function test_Swap_RevertsWhenTheTreasuryIsUnderfunded() public {
        vm.deal(address(guard), HBAR);
        uint256 hbarIn = 2 * HBAR;
        uint256 minOut = _floor(hbarIn);

        (bool ok, string memory reason,,,) = guard.previewSwap(address(router), _path(), hbarIn, minOut);
        assertFalse(ok);
        assertEq(reason, "INSUFFICIENT_TREASURY_BALANCE");

        vm.expectRevert(abi.encodeWithSelector(AgentTreasuryGuard.InsufficientTreasuryBalance.selector, hbarIn, HBAR));
        _swap(hbarIn, minOut);
    }

    function test_Swap_RejectsAStrategyTagThatIsTooLong() public {
        bytes memory tag = new bytes(guard.MAX_STRATEGY_TAG_LENGTH() + 1);
        vm.expectRevert(AgentTreasuryGuard.StrategyTagTooLong.selector);
        vm.prank(operator);
        guard.swapExactHbarForTokens(address(router), _path(), HBAR, 1, string(tag));
    }

    function test_Swap_EnforcesTheCapsAndTheDailyWindowResets() public {
        // Over the per-tx cap.
        _expectViolation("EXCEEDS_MAX_TX_CAP", 11 * HBAR);
        _swap(11 * HBAR, 1);

        // Four 5 HBAR swaps reach the 20 HBAR daily cap exactly (5 is at, not above, the threshold).
        uint256 five = 5 * HBAR;
        for (uint256 i; i < 4; ++i) {
            _swap(five, _floor(five));
        }
        assertEq(guard.getCurrentDaySpentWei(), DAILY);
        assertEq(guard.getRemainingDailyLimitWei(), 0);

        uint256 oneFloor = _floor(HBAR);
        _expectViolation("EXCEEDS_DAILY_LIMIT", HBAR);
        _swap(HBAR, oneFloor);

        vm.warp(block.timestamp + 1 days);
        assertEq(guard.getCurrentDaySpentWei(), 0);
        _swap(HBAR, oneFloor);
        assertEq(guard.dailySpentWei(), HBAR);
        assertEq(guard.approvedActionsCount(), 5);
    }

    function test_Swap_CannotBeReenteredEvenByTheOperator() public {
        // Worst case: the router itself is the operator and calls back into the Guard mid-swap.
        router.setGuard(address(guard));
        router.setMode(MockRouterV1.Mode.Reenter);
        guard.setAgentOperator(address(router));

        uint256 hbarIn = 2 * HBAR;
        uint256 minOut = _floor(hbarIn);
        vm.expectRevert(
            abi.encodeWithSelector(
                AgentTreasuryGuard.SwapFailed.selector,
                address(router),
                abi.encodeWithSelector(AgentTreasuryGuard.ReentrancyGuardReentrantCall.selector)
            )
        );
        router.attack(_path(), hbarIn, minOut);
        assertEq(guard.dailySpentWei(), 0);
    }

    // ---------------------------------------------------------------------------------------------
    // Owner approval above the autonomous threshold ("approve-and-execute")
    // ---------------------------------------------------------------------------------------------

    function test_Approval_AboveTheThresholdNeedsTheOwnerAndIsSingleUse() public {
        uint256 hbarIn = 6 * HBAR; // above the 5 HBAR threshold, within the 10 HBAR cap
        uint256 minOut = _floor(hbarIn);

        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn);
        _swap(hbarIn, minOut);

        (bool ok, string memory reason,,, bytes32 h) =
            guard.previewSwap(address(router), _path(), hbarIn, minOut);
        assertFalse(ok);
        assertEq(reason, "EXCEEDS_APPROVAL_THRESHOLD");

        uint256 expiry = block.timestamp + 1 hours;
        vm.expectEmit(true, true, true, true, address(guard));
        emit AgentTreasuryGuard.SwapApproved(h, address(router), address(usdc), hbarIn, expiry);
        guard.approveSwap(address(router), _path(), hbarIn, expiry);
        assertEq(guard.swapApprovalExpiry(h), expiry);

        (ok, reason,,,) = guard.previewSwap(address(router), _path(), hbarIn, minOut);
        assertTrue(ok, "the preview sees the approval");

        vm.expectEmit(true, false, false, false, address(guard));
        emit AgentTreasuryGuard.SwapApprovalConsumed(h);
        uint256 out = _swap(hbarIn, minOut);
        assertEq(usdc.balanceOf(recipient), out);
        assertEq(guard.swapApprovalExpiry(h), 0, "consumed");

        // Single use: the same swap needs a fresh approval.
        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn);
        _swap(hbarIn, minOut);
    }

    function test_Approval_ExpiresAndCanBeRevoked() public {
        uint256 hbarIn = 6 * HBAR;
        uint256 minOut = _floor(hbarIn);

        bytes32 h = _approve(hbarIn);
        vm.warp(block.timestamp + 1 hours + 1);
        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn);
        _swap(hbarIn, minOut);

        h = _approve(hbarIn);
        vm.expectEmit(true, false, false, false, address(guard));
        emit AgentTreasuryGuard.SwapApprovalRevoked(h);
        guard.revokeSwapApproval(h);
        assertEq(guard.swapApprovalExpiry(h), 0);
        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn);
        _swap(hbarIn, minOut);

        guard.revokeSwapApproval(h); // revoking nothing is a no-op, not an error
    }

    function test_Approval_IsBoundToTheExactActionAndOperator() public {
        uint256 hbarIn = 6 * HBAR;
        uint256 minOut = _floor(hbarIn);
        uint256 minOutPlusOne = _floor(hbarIn + 1);
        _approve(hbarIn);

        // a different amount
        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn + 1);
        _swap(hbarIn + 1, minOutPlusOne);

        // a different path (allowlisted, but not the approved route)
        address mid = makeAddr("midToken");
        guard.setAllowedToken(mid, true);
        address[] memory p = new address[](3);
        p[0] = WHBAR;
        p[1] = mid;
        p[2] = address(usdc);
        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn);
        _swapAs(operator, p, hbarIn, minOut);

        // a rotated operator inherits nothing
        address newOperator = makeAddr("newOperator");
        guard.setAgentOperator(newOperator);
        _expectViolation("EXCEEDS_APPROVAL_THRESHOLD", hbarIn);
        _swapAs(newOperator, _path(), hbarIn, minOut);
    }

    function test_Approval_DoesNotLiftTheHardCaps() public {
        // Above the per-tx cap: an approval is not enough.
        uint256 big = 11 * HBAR;
        uint256 bigFloor = _floor(big);
        _approve(big);
        _expectViolation("EXCEEDS_MAX_TX_CAP", big);
        _swap(big, bigFloor);

        // 16 HBAR already spent today; an approved 6 HBAR would pass 20.
        for (uint256 i; i < 4; ++i) {
            _swap(4 * HBAR, _floor(4 * HBAR));
        }
        uint256 six = 6 * HBAR;
        uint256 sixFloor = _floor(six);
        bytes32 h = _approve(six);
        _expectViolation("EXCEEDS_DAILY_LIMIT", six);
        _swap(six, sixFloor);
        assertGt(guard.swapApprovalExpiry(h), 0, "a failed swap does not burn the approval");
    }

    function test_Approval_OnlyTheOwnerAndWithASaneExpiry() public {
        address[] memory p = _path();
        uint256 hbarIn = 6 * HBAR;

        vm.prank(operator);
        vm.expectRevert(AgentTreasuryGuard.NotOwner.selector);
        guard.approveSwap(address(router), p, hbarIn, block.timestamp + 1 hours);

        vm.expectRevert(abi.encodeWithSelector(AgentTreasuryGuard.InvalidApprovalExpiry.selector, block.timestamp));
        guard.approveSwap(address(router), p, hbarIn, block.timestamp);

        uint256 tooFar = block.timestamp + 1 days + 1;
        vm.expectRevert(abi.encodeWithSelector(AgentTreasuryGuard.InvalidApprovalExpiry.selector, tooFar));
        guard.approveSwap(address(router), p, hbarIn, tooFar);

        guard.approveSwap(address(router), p, hbarIn, block.timestamp + 1 days); // the longest allowed

        vm.expectRevert(AgentTreasuryGuard.ZeroAmount.selector);
        guard.approveSwap(address(router), p, 0, block.timestamp + 1 hours);

        address[] memory one = new address[](1);
        one[0] = address(usdc);
        vm.expectRevert(AgentTreasuryGuard.InvalidPath.selector);
        guard.approveSwap(address(router), one, hbarIn, block.timestamp + 1 hours);

        vm.prank(operator);
        vm.expectRevert(AgentTreasuryGuard.NotOwner.selector);
        guard.revokeSwapApproval(bytes32(uint256(1)));
    }

    // ---------------------------------------------------------------------------------------------
    // Owner and operator never overlap
    // ---------------------------------------------------------------------------------------------

    function test_Roles_ConstructorRejectsAnOperatorEqualToTheDeployer() public {
        vm.expectRevert(AgentTreasuryGuard.OperatorIsOwner.selector);
        new AgentTreasuryGuard(address(this), MAX_TX, DAILY, THRESHOLD, MAX_SLIPPAGE_BPS);
    }

    function test_Roles_TheOperatorCannotAdminister() public {
        address[] memory p = _path();
        bytes[] memory calls = new bytes[](9);
        calls[0] = abi.encodeCall(guard.setPolicyLimits, (MAX_TX * 100, DAILY * 100, THRESHOLD * 100, 10_000));
        calls[1] = abi.encodeCall(guard.setAllowedRouter, (stranger, true));
        calls[2] = abi.encodeCall(guard.setAllowedToken, (stranger, true));
        calls[3] = abi.encodeCall(guard.setSwapRecipient, (operator));
        calls[4] = abi.encodeCall(guard.setAgentOperator, (stranger));
        calls[5] = abi.encodeCall(guard.approveSwap, (address(router), p, 6 * HBAR, block.timestamp + 1 hours));
        calls[6] = abi.encodeCall(guard.pause, ());
        calls[7] = abi.encodeCall(guard.rescueHbar, (operator, HBAR));
        calls[8] = abi.encodeCall(guard.transferOwnership, (operator));
        for (uint256 i; i < calls.length; ++i) {
            vm.prank(operator);
            (bool ok, bytes memory ret) = address(guard).call(calls[i]);
            assertFalse(ok, "operator must not administer");
            assertEq(bytes4(ret), AgentTreasuryGuard.NotOwner.selector);
        }
        // and the agent really cannot lift its own limits
        assertEq(guard.maxTxAmountWei(), MAX_TX);
        assertEq(guard.swapRecipient(), recipient);
    }

    function test_Roles_OwnerAndOperatorCanNeverBeTheSameAddress() public {
        vm.expectRevert(AgentTreasuryGuard.OperatorIsOwner.selector);
        guard.setAgentOperator(owner);

        vm.expectRevert(AgentTreasuryGuard.OperatorIsOwner.selector);
        guard.transferOwnership(operator);

        // The operator is rotated onto the pending owner after the transfer started: accepting must fail.
        address newOwner = makeAddr("newOwner");
        guard.transferOwnership(newOwner);
        guard.setAgentOperator(newOwner);
        vm.prank(newOwner);
        vm.expectRevert(AgentTreasuryGuard.OperatorIsOwner.selector);
        guard.acceptOwnership();
        assertEq(guard.owner(), owner);
    }

    function test_Roles_RoutersAndTokensAreSeparateAllowlists() public view {
        assertTrue(guard.isAllowedRouter(address(router)));
        assertFalse(guard.isAllowedRouter(address(usdc)));
        assertFalse(guard.isAllowedRouter(WHBAR));
        assertTrue(guard.isAllowedToken(address(usdc)));
        assertFalse(guard.isAllowedToken(address(router)));

        // The ledger path only accepts routers.
        (bool ok, string memory why) = guard.checkActionPolicy(address(usdc), HBAR, 50);
        assertFalse(ok);
        assertEq(why, "ROUTER_NOT_ALLOWLISTED");
    }

    function test_Roles_TwoStepOwnershipAndRescue() public {
        address newOwner = makeAddr("newMultisigOwner");
        address rescueTo = makeAddr("rescueTo");

        vm.deal(address(this), 5 * HBAR);
        vm.expectEmit(true, false, false, true, address(guard));
        emit AgentTreasuryGuard.TreasuryFunded(address(this), 3 * HBAR, TREASURY + 3 * HBAR);
        (bool funded,) = address(guard).call{value: 3 * HBAR}("");
        assertTrue(funded);
        assertEq(address(guard).balance, TREASURY + 3 * HBAR);

        guard.transferOwnership(newOwner);
        assertEq(guard.pendingOwner(), newOwner);

        vm.prank(newOwner);
        guard.acceptOwnership();
        assertEq(guard.owner(), newOwner);
        assertEq(guard.pendingOwner(), address(0));

        // The previous owner lost every admin right.
        vm.expectRevert(AgentTreasuryGuard.NotOwner.selector);
        guard.pause();

        vm.prank(newOwner);
        guard.rescueHbar(rescueTo, 3 * HBAR);
        assertEq(rescueTo.balance, 3 * HBAR);
        assertEq(address(guard).balance, TREASURY);
    }

    // ---------------------------------------------------------------------------------------------
    // Ledger path: evaluateAndRecordAction
    // ---------------------------------------------------------------------------------------------

    function test_Ledger_AllowedWithinBounds() public {
        uint256 amount = 3 * HBAR;
        string memory tag = "LEDGER_DCA";

        vm.expectEmit(true, true, false, true, address(guard));
        emit AgentTreasuryGuard.ActionApproved(operator, address(router), amount, 100, tag);

        vm.prank(operator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(address(router), amount, 100, tag);

        assertTrue(allowed);
        assertEq(reason, "APPROVED");
        assertEq(guard.dailySpentWei(), amount);
        assertEq(guard.getRemainingDailyLimitWei(), DAILY - amount);
        assertEq(guard.approvedActionsCount(), 1);
        assertEq(guard.rejectedActionsCount(), 0);
        assertEq(address(guard).balance, TREASURY, "the ledger path moves no funds");
    }

    function test_Ledger_RecordsRejectionsWithoutReverting() public {
        string[4] memory expected =
            ["EXCEEDS_MAX_TX_CAP", "EXCEEDS_APPROVAL_THRESHOLD", "ROUTER_NOT_ALLOWLISTED", "SLIPPAGE_TOO_HIGH"];
        uint256[4] memory amounts = [12 * HBAR, 6 * HBAR, 1 * HBAR, 2 * HBAR];
        uint256[4] memory slippage = [uint256(50), 75, 50, 300];
        address[4] memory targets = [address(router), address(router), makeAddr("unverifiedRouter"), address(router)];

        for (uint256 i; i < 4; ++i) {
            vm.expectEmit(true, true, false, true, address(guard));
            emit AgentTreasuryGuard.ActionRejected(operator, targets[i], amounts[i], expected[i], "TAG");
            vm.prank(operator);
            (bool allowed, string memory reason) =
                guard.evaluateAndRecordAction(targets[i], amounts[i], slippage[i], "TAG");
            assertFalse(allowed);
            assertEq(reason, expected[i]);
        }
        assertEq(guard.rejectedActionsCount(), 4);
        assertEq(guard.dailySpentWei(), 0);
    }

    function test_Ledger_DailyLimitAndNextDayReset() public {
        for (uint256 i; i < 4; ++i) {
            vm.prank(operator);
            (bool ok,) = guard.evaluateAndRecordAction(address(router), 5 * HBAR, 50, "DCA_TRANCHE");
            assertTrue(ok);
        }
        assertEq(guard.getRemainingDailyLimitWei(), 0);

        vm.prank(operator);
        (bool allowed, string memory reason) = guard.evaluateAndRecordAction(address(router), HBAR, 50, "DCA_TRANCHE");
        assertFalse(allowed);
        assertEq(reason, "EXCEEDS_DAILY_LIMIT");

        vm.warp(block.timestamp + 1 days);
        assertEq(guard.getRemainingDailyLimitWei(), DAILY);
        vm.prank(operator);
        (allowed, reason) = guard.evaluateAndRecordAction(address(router), 4 * HBAR, 50, "DCA_TRANCHE");
        assertTrue(allowed);
        assertEq(guard.getCurrentDaySpentWei(), 4 * HBAR);
    }

    function test_Ledger_RejectsAStrategyTagThatIsTooLong() public {
        bytes memory tag = new bytes(guard.MAX_STRATEGY_TAG_LENGTH() + 1);
        vm.prank(operator);
        vm.expectRevert(AgentTreasuryGuard.StrategyTagTooLong.selector);
        guard.evaluateAndRecordAction(address(router), HBAR, 50, string(tag));
    }

    function test_Ledger_PauseIsEnforced() public {
        guard.pause();
        assertTrue(guard.paused());

        vm.prank(operator);
        vm.expectRevert(AgentTreasuryGuard.EnforcedPause.selector);
        guard.evaluateAndRecordAction(address(router), HBAR, 50, "PAUSED");

        guard.unpause();
        vm.prank(operator);
        (bool allowed,) = guard.evaluateAndRecordAction(address(router), HBAR, 50, "UNPAUSED");
        assertTrue(allowed);
    }

    // ---------------------------------------------------------------------------------------------
    // Fuzz
    // ---------------------------------------------------------------------------------------------

    function testFuzz_Ledger_AmountAndSlippageBounds(uint256 amount, uint256 slippageBps) public {
        amount = bound(amount, 0, 50 * HBAR);
        slippageBps = bound(slippageBps, 0, 10_000);

        vm.prank(operator);
        (bool allowed, string memory reason) =
            guard.evaluateAndRecordAction(address(router), amount, slippageBps, "FUZZ_EVAL");

        if (slippageBps > MAX_SLIPPAGE_BPS) {
            assertFalse(allowed);
            assertEq(reason, "SLIPPAGE_TOO_HIGH");
        } else if (amount > MAX_TX) {
            assertFalse(allowed);
            assertEq(reason, "EXCEEDS_MAX_TX_CAP");
        } else if (amount > THRESHOLD) {
            assertFalse(allowed);
            assertEq(reason, "EXCEEDS_APPROVAL_THRESHOLD");
        } else {
            assertTrue(allowed);
            assertEq(reason, "APPROVED");
            assertEq(guard.dailySpentWei(), amount);
        }
    }

    function testFuzz_Ledger_DailyRolloverResetsCleanly(uint256 first, uint256 second, uint256 warpSeconds) public {
        first = bound(first, 1, THRESHOLD);
        second = bound(second, 1, THRESHOLD);
        warpSeconds = bound(warpSeconds, 1 days, 365 days);

        vm.prank(operator);
        (bool ok1,) = guard.evaluateAndRecordAction(address(router), first, MAX_SLIPPAGE_BPS, "DAY_1");
        assertTrue(ok1);
        assertEq(guard.getCurrentDaySpentWei(), first);

        vm.warp(block.timestamp + warpSeconds);
        assertEq(guard.getCurrentDaySpentWei(), 0);

        vm.prank(operator);
        (bool ok2,) = guard.evaluateAndRecordAction(address(router), second, MAX_SLIPPAGE_BPS, "DAY_N");
        assertTrue(ok2);
        assertEq(guard.getCurrentDaySpentWei(), second);
    }

    /// The slippage floor accepts exactly the minimums at or above it, and a swap that passes delivers them.
    function testFuzz_Swap_FloorIsExactAndTheRecipientGetsAtLeastTheMinimum(uint256 hbarIn, uint256 minOut) public {
        hbarIn = bound(hbarIn, 1_000, THRESHOLD);
        uint256 quote = router.quote(hbarIn);
        uint256 floor = _floor(hbarIn);
        minOut = bound(minOut, 0, quote + 10); // includes values above the quote

        (bool previewOk,,,,) = guard.previewSwap(address(router), _path(), hbarIn, minOut);
        assertEq(previewOk, minOut >= floor && minOut <= quote, "preview matches the rule");

        address[] memory p = _path();
        vm.prank(operator);
        try guard.swapExactHbarForTokens(address(router), p, hbarIn, minOut, "FUZZ") returns (uint256 out) {
            assertTrue(previewOk, "a swap the preview rejects must not succeed");
            assertGe(minOut, floor, "accepted a minimum below the floor");
            assertGe(out, minOut);
            assertEq(usdc.balanceOf(recipient), out);
        } catch {
            assertFalse(previewOk, "a swap the preview allows must succeed");
        }
    }

    /// Whatever the operator tries, the day's spend never passes the cap and every tinybar is accounted for.
    function testFuzz_Swap_DailySpendNeverExceedsTheCap(uint256[6] memory amounts) public {
        address[] memory p = _path();
        uint256 spent;
        for (uint256 i; i < amounts.length; ++i) {
            uint256 hbarIn = bound(amounts[i], 1_000, 12 * HBAR); // includes amounts over the threshold and cap
            uint256 minOut = _floor(hbarIn);
            vm.prank(operator);
            try guard.swapExactHbarForTokens(address(router), p, hbarIn, minOut, "FUZZ") {
                spent += hbarIn;
            } catch {}
        }
        assertLe(guard.dailySpentWei(), DAILY);
        assertEq(guard.dailySpentWei(), spent);
        assertEq(address(guard).balance, TREASURY - spent);
        assertEq(address(router).balance, spent);
        assertEq(usdc.balanceOf(address(guard)), 0);
    }
}
