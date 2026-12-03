// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

/// @dev The only router calls the Guard will ever make (SaucerSwap V1, a Uniswap-V2-style router). The Guard
///      encodes these calls itself and never forwards caller-supplied calldata.
interface ISwapRouterV1 {
    function getAmountsOut(uint256 amountIn, address[] calldata path)
        external
        view
        returns (uint256[] memory amounts);

    function swapExactETHForTokens(
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external payable returns (uint256[] memory amounts);
}

interface IBalanceOf {
    function balanceOf(address account) external view returns (uint256);
}

/**
 * @title AgentTreasuryGuard
 * @author Rachax402
 * @notice Spending guardrails for an autonomous agent on Hedera. The Guard holds the HBAR; the agent (the
 *         operator) can spend it only through `swapExactHbarForTokens`, which enforces on-chain: a per-tx cap,
 *         a UTC-day cap, router and token allowlists, a slippage floor taken from the router's own quote, an
 *         output recipient the operator cannot choose, and owner approval above a threshold.
 * @dev UNITS. On Hedera `msg.value`, balances and every `*Wei` value here are TINYBARS (1 HBAR = 1e8), not wei.
 *      The `*Wei` names are legacy and kept so ABIs and tooling do not change.
 *
 *      ROLES never overlap. `owner` administers (limits, allowlists, recipient, approvals, pause, rescue) and
 *      cannot trade. `operator` trades and cannot administer, so the agent cannot raise its own limits.
 *
 *      SLIPPAGE. The quote is read in the same transaction, so the floor stops a lax or zero `amountOutMin` and
 *      any shortfall against the router's price at execution (the realized output is also measured). It is not
 *      a price oracle: it does not protect against a pool that was already manipulated. The per-tx and daily
 *      caps bound that exposure.
 */
contract AgentTreasuryGuard {
    // Errors
    error NotOwner();
    error NotAuthorizedOperator(address caller);
    error NotPendingOwner();
    error PendingOwnerAlreadySet(address pendingOwner);
    error OperatorIsOwner();
    error EnforcedPause();
    error InvalidAddress();
    error InvalidPolicyLimits();
    error InvalidSlippageBps(uint256 slippageBps);
    error StrategyTagTooLong();
    error PolicyViolation(string reason, address target, uint256 amountWei);
    error InsufficientTreasuryBalance(uint256 required, uint256 available);
    error SwapFailed(address router, bytes returnData);
    error InsufficientOutput(uint256 received, uint256 minimum);
    error BalanceQueryFailed(address token);
    error InvalidPath();
    error ZeroAmount();
    error InvalidApprovalExpiry(uint256 expiresAt);
    error RescueTransferFailed();
    error ZeroRescueAmount();
    error ReentrancyGuardReentrantCall();

    // Constants
    uint256 public constant MAX_BPS = 10_000;
    uint256 public constant MAX_STRATEGY_TAG_LENGTH = 128;
    /// @dev Longest swap route (tokens, so 4 means 3 hops).
    uint256 public constant MAX_PATH_LENGTH = 4;
    /// @dev Longest an owner approval can stay valid.
    uint256 public constant MAX_APPROVAL_TTL = 1 days;

    // State
    address private s_owner;
    address private s_pendingOwner;
    address private s_agentOperator;
    /// @dev Where swapped tokens are delivered. Owner-set; the operator cannot change or choose it.
    address private s_swapRecipient;
    bool private s_paused;
    uint256 private s_unlocked;

    /// @dev Largest single spend, in tinybars.
    uint256 private s_maxTxAmountWei;

    /// @dev Largest cumulative spend per UTC day, in tinybars.
    uint256 private s_dailySpendLimitWei;

    /// @dev Spends above this need an owner approval (`approveSwap`), in tinybars.
    uint256 private s_approvalThresholdWei;

    /// @dev Largest tolerated shortfall against the router's quote, in basis points (100 = 1.00%).
    uint256 private s_maxSlippageBps;

    /// @dev Routers the Guard may call. Routers only: tokens belong in `s_allowedTokens`.
    mapping(address => bool) private s_allowedRouters;

    /// @dev Tokens that may appear in a swap path.
    mapping(address => bool) private s_allowedTokens;

    /// @dev actionHash => unix time the owner's approval expires (0 = none). Single use.
    mapping(bytes32 => uint256) private s_swapApprovalExpiry;

    /// @dev Current UTC day index (`block.timestamp / 1 days`).
    uint256 private s_currentDay;

    /// @dev Cumulative approved spend in the current UTC day, in tinybars.
    uint256 private s_dailySpentWei;

    /// @dev Total count of approved actions (telemetry).
    uint256 private s_approvedActionsCount;

    /// @dev Total count of rejected actions (telemetry).
    uint256 private s_rejectedActionsCount;

    /// @dev Outcome of the swap policy. `reason` is "APPROVED" when `allowed`.
    struct SwapCheck {
        bool allowed;
        bool needsApproval;
        string reason;
        bytes32 actionHash;
        uint256 quoteOut;
        uint256 impliedSlippageBps;
    }

    // Events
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
    event SwapExecuted(
        address indexed operator,
        address indexed router,
        address indexed tokenOut,
        uint256 hbarIn,
        uint256 amountOut,
        uint256 quoteOut,
        uint256 impliedSlippageBps,
        string strategyTag
    );
    event SwapApproved(
        bytes32 indexed actionHash,
        address indexed router,
        address indexed tokenOut,
        uint256 hbarIn,
        uint256 expiresAt
    );
    event SwapApprovalRevoked(bytes32 indexed actionHash);
    event SwapApprovalConsumed(bytes32 indexed actionHash);
    event PolicyLimitsUpdated(
        uint256 maxTxAmountWei,
        uint256 dailySpendLimitWei,
        uint256 approvalThresholdWei,
        uint256 maxSlippageBps
    );
    event AllowedRouterUpdated(address indexed router, bool allowed);
    event AllowedTokenUpdated(address indexed token, bool allowed);
    event SwapRecipientUpdated(address indexed previousRecipient, address indexed newRecipient);
    event AgentOperatorUpdated(address indexed previousOperator, address indexed newOperator);
    event TreasuryFunded(address indexed sender, uint256 amountWei, uint256 newBalance);
    event TreasuryRescued(address indexed recipient, uint256 amountWei);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed pendingOwner);
    event OwnershipTransferCanceled(address indexed owner, address indexed canceledPendingOwner);
    event Paused(address account);
    event Unpaused(address account);

    // Modifiers
    modifier onlyOwner() {
        if (msg.sender != s_owner) {
            revert NotOwner();
        }
        _;
    }

    /// @dev Operator only. The owner is deliberately excluded: administering and trading are separate keys.
    modifier onlyOperator() {
        if (msg.sender != s_agentOperator) {
            revert NotAuthorizedOperator(msg.sender);
        }
        _;
    }

    modifier whenNotPaused() {
        if (s_paused) {
            revert EnforcedPause();
        }
        _;
    }

    modifier nonZeroAddress(address a) {
        if (a == address(0)) {
            revert InvalidAddress();
        }
        _;
    }

    modifier nonReentrant() {
        if (s_unlocked == 0) {
            revert ReentrancyGuardReentrantCall();
        }
        s_unlocked = 0;
        _;
        s_unlocked = 1;
    }

    /// @param agentOperator_ The agent's hot key. Must differ from the deployer, who becomes the owner.
    constructor(
        address agentOperator_,
        uint256 maxTxAmountWei_,
        uint256 dailySpendLimitWei_,
        uint256 approvalThresholdWei_,
        uint256 maxSlippageBps_
    ) nonZeroAddress(agentOperator_) {
        if (agentOperator_ == msg.sender) {
            revert OperatorIsOwner();
        }
        _validatePolicyLimits(
            maxTxAmountWei_,
            dailySpendLimitWei_,
            approvalThresholdWei_,
            maxSlippageBps_
        );

        s_owner = msg.sender;
        s_agentOperator = agentOperator_;
        s_swapRecipient = msg.sender;
        s_unlocked = 1;

        s_maxTxAmountWei = maxTxAmountWei_;
        s_dailySpendLimitWei = dailySpendLimitWei_;
        s_approvalThresholdWei = approvalThresholdWei_;
        s_maxSlippageBps = maxSlippageBps_;
        s_currentDay = block.timestamp / 1 days;

        emit AgentOperatorUpdated(address(0), agentOperator_);
        emit SwapRecipientUpdated(address(0), msg.sender);
        emit PolicyLimitsUpdated(
            maxTxAmountWei_,
            dailySpendLimitWei_,
            approvalThresholdWei_,
            maxSlippageBps_
        );
    }

    /// @notice Fund the treasury. HBAR only; the Guard holds no tokens.
    receive() external payable {
        emit TreasuryFunded(msg.sender, msg.value, address(this).balance);
    }

    // Enforced execution

    /**
     * @notice Swaps `hbarIn` tinybars from the treasury for tokens on an allowlisted SaucerSwap V1 router.
     *         This is the Guard's only way to spend, and it enforces every rule on-chain:
     *         - the router and every token in `path` are allowlisted;
     *         - `hbarIn` is within the per-tx cap and the UTC-day cap, and above the approval threshold only
     *           with a live owner approval (`approveSwap`), which this call consumes;
     *         - `amountOutMin` is at least the router's own `getAmountsOut` quote minus `maxSlippageBps`;
     *         - the tokens go to `swapRecipient()`, never to a caller-chosen address;
     *         - the recipient's realized balance gain is measured and must reach `amountOutMin`.
     *         Reverts on any violation. The tokens never touch the Guard, so it holds nothing to drain.
     * @param router Allowlisted SaucerSwap V1 router.
     * @param path Route of allowlisted tokens, starting with WHBAR.
     * @param hbarIn Tinybars to spend from the treasury balance.
     * @param amountOutMin Minimum output; must clear the slippage floor.
     * @param strategyTag Short label for the audit trail.
     * @return amountOut Tokens the recipient actually received.
     */
    function swapExactHbarForTokens(
        address router,
        address[] calldata path,
        uint256 hbarIn,
        uint256 amountOutMin,
        string calldata strategyTag
    ) external whenNotPaused onlyOperator nonReentrant returns (uint256 amountOut) {
        if (bytes(strategyTag).length > MAX_STRATEGY_TAG_LENGTH) {
            revert StrategyTagTooLong();
        }
        _rollDay();

        SwapCheck memory c = _checkSwap(router, path, hbarIn, amountOutMin);
        if (!c.allowed) {
            revert PolicyViolation(c.reason, router, hbarIn);
        }
        if (address(this).balance < hbarIn) {
            revert InsufficientTreasuryBalance(hbarIn, address(this).balance);
        }

        // Effects before the external call.
        s_dailySpentWei += hbarIn;
        s_approvedActionsCount += 1;
        if (c.needsApproval) {
            delete s_swapApprovalExpiry[c.actionHash];
            emit SwapApprovalConsumed(c.actionHash);
        }
        emit ActionApproved(msg.sender, router, hbarIn, c.impliedSlippageBps, strategyTag);

        amountOut = _swap(router, path, hbarIn, amountOutMin);

        emit SwapExecuted(
            msg.sender,
            router,
            path[path.length - 1],
            hbarIn,
            amountOut,
            c.quoteOut,
            c.impliedSlippageBps,
            strategyTag
        );
    }

    /**
     * @notice Ledger and dry-run path: records an `ActionApproved` or `ActionRejected` verdict on-chain without
     *         moving funds, and never reverts on a violation, so rejected attempts stay visible on HashScan.
     * @dev `slippageBps` is a caller CLAIM checked only against the cap; it is not tied to any calldata. Slippage
     *      is enforced only inside `swapExactHbarForTokens`. An approved verdict spends daily budget, and owner
     *      approvals do not apply here, so do not call this before a swap (the swap records itself).
     * @param target Allowlisted router.
     * @param amountWei Proposed spend in tinybars.
     * @param slippageBps Claimed slippage in basis points.
     * @param strategyTag Short label for the audit trail.
     * @return allowed True if every check passed.
     * @return reason "APPROVED", or the rejection code.
     */
    function evaluateAndRecordAction(
        address target,
        uint256 amountWei,
        uint256 slippageBps,
        string calldata strategyTag
    )
        external
        whenNotPaused
        onlyOperator
        returns (bool allowed, string memory reason)
    {
        return _evaluateAndRecord(target, amountWei, slippageBps, strategyTag);
    }

    // Simulation

    /**
     * @notice Exactly what `swapExactHbarForTokens` would decide right now, including the router's live quote,
     *         the implied slippage, the approval status, the pause flag and the treasury balance.
     * @return allowed True if the swap would pass.
     * @return reason "APPROVED", or the rejection code.
     * @return quoteOut The router's quoted output for `hbarIn` (0 if it could not quote).
     * @return impliedSlippageBps Shortfall of `amountOutMin` against the quote, in basis points.
     * @return actionHash Hash an owner approval must be given for (see `approveSwap`).
     */
    function previewSwap(
        address router,
        address[] calldata path,
        uint256 hbarIn,
        uint256 amountOutMin
    )
        external
        view
        returns (
            bool allowed,
            string memory reason,
            uint256 quoteOut,
            uint256 impliedSlippageBps,
            bytes32 actionHash
        )
    {
        SwapCheck memory c = _checkSwap(router, path, hbarIn, amountOutMin);
        if (s_paused) {
            c.allowed = false;
            c.reason = "PAUSED";
        } else if (c.allowed && address(this).balance < hbarIn) {
            c.allowed = false;
            c.reason = "INSUFFICIENT_TREASURY_BALANCE";
        }
        return (c.allowed, c.reason, c.quoteOut, c.impliedSlippageBps, c.actionHash);
    }

    /// @notice Policy check for a claimed slippage (view). Does not quote the router; see `previewSwap`.
    function checkActionPolicy(
        address target,
        uint256 amountWei,
        uint256 slippageBps
    ) public view returns (bool allowed, string memory reason) {
        if (!s_allowedRouters[target]) {
            return (false, "ROUTER_NOT_ALLOWLISTED");
        }
        if (slippageBps > s_maxSlippageBps) {
            return (false, "SLIPPAGE_TOO_HIGH");
        }
        if (amountWei > s_maxTxAmountWei) {
            return (false, "EXCEEDS_MAX_TX_CAP");
        }
        if (amountWei > s_approvalThresholdWei) {
            return (false, "EXCEEDS_APPROVAL_THRESHOLD");
        }

        uint256 currentDaySpent = getCurrentDaySpentWei();
        if (currentDaySpent + amountWei > s_dailySpendLimitWei) {
            return (false, "EXCEEDS_DAILY_LIMIT");
        }

        return (true, "APPROVED");
    }

    /// @notice The hash an owner approval is stored under. Bound to the current operator, so rotating the
    ///         operator voids every outstanding approval.
    function hashSwap(
        address router,
        address[] calldata path,
        uint256 hbarIn
    ) public view returns (bytes32) {
        return keccak256(abi.encode(s_agentOperator, router, path, hbarIn));
    }

    // Owner approvals

    /**
     * @notice Approves ONE swap above the autonomous threshold: this operator, this router, this path and this
     *         amount, until `expiresAt` (at most `MAX_APPROVAL_TTL` ahead). Consumed by the swap that uses it.
     *         The per-tx and daily caps still apply.
     */
    function approveSwap(
        address router,
        address[] calldata path,
        uint256 hbarIn,
        uint256 expiresAt
    ) external onlyOwner {
        if (hbarIn == 0) {
            revert ZeroAmount();
        }
        if (path.length < 2 || path.length > MAX_PATH_LENGTH) {
            revert InvalidPath();
        }
        if (expiresAt <= block.timestamp || expiresAt > block.timestamp + MAX_APPROVAL_TTL) {
            revert InvalidApprovalExpiry(expiresAt);
        }

        bytes32 actionHash = hashSwap(router, path, hbarIn);
        s_swapApprovalExpiry[actionHash] = expiresAt;
        emit SwapApproved(actionHash, router, path[path.length - 1], hbarIn, expiresAt);
    }

    function revokeSwapApproval(bytes32 actionHash) external onlyOwner {
        if (s_swapApprovalExpiry[actionHash] != 0) {
            delete s_swapApprovalExpiry[actionHash];
            emit SwapApprovalRevoked(actionHash);
        }
    }

    // Admin configuration

    function setPolicyLimits(
        uint256 maxTxAmountWei_,
        uint256 dailySpendLimitWei_,
        uint256 approvalThresholdWei_,
        uint256 maxSlippageBps_
    ) external onlyOwner {
        _validatePolicyLimits(
            maxTxAmountWei_,
            dailySpendLimitWei_,
            approvalThresholdWei_,
            maxSlippageBps_
        );

        s_maxTxAmountWei = maxTxAmountWei_;
        s_dailySpendLimitWei = dailySpendLimitWei_;
        s_approvalThresholdWei = approvalThresholdWei_;
        s_maxSlippageBps = maxSlippageBps_;

        emit PolicyLimitsUpdated(
            maxTxAmountWei_,
            dailySpendLimitWei_,
            approvalThresholdWei_,
            maxSlippageBps_
        );
    }

    /// @notice Allowlists a ROUTER (a contract the Guard may call). Never a token.
    function setAllowedRouter(
        address router,
        bool allowed
    ) external onlyOwner nonZeroAddress(router) {
        s_allowedRouters[router] = allowed;
        emit AllowedRouterUpdated(router, allowed);
    }

    /// @notice Allowlists a TOKEN that may appear in a swap path. Tokens are never call targets.
    function setAllowedToken(
        address token,
        bool allowed
    ) external onlyOwner nonZeroAddress(token) {
        s_allowedTokens[token] = allowed;
        emit AllowedTokenUpdated(token, allowed);
    }

    /// @notice Sets where swapped tokens are delivered. The account must already be associated with the token.
    function setSwapRecipient(
        address recipient
    ) external onlyOwner nonZeroAddress(recipient) {
        address previous = s_swapRecipient;
        s_swapRecipient = recipient;
        emit SwapRecipientUpdated(previous, recipient);
    }

    function setAgentOperator(
        address newOperator
    ) external onlyOwner nonZeroAddress(newOperator) {
        if (newOperator == s_owner) {
            revert OperatorIsOwner();
        }
        address previous = s_agentOperator;
        s_agentOperator = newOperator;
        emit AgentOperatorUpdated(previous, newOperator);
    }

    function pause() external onlyOwner {
        s_paused = true;
        emit Paused(msg.sender);
    }

    function unpause() external onlyOwner {
        s_paused = false;
        emit Unpaused(msg.sender);
    }

    function rescueHbar(
        address to,
        uint256 amountWei
    ) external onlyOwner nonZeroAddress(to) nonReentrant {
        if (amountWei == 0) {
            revert ZeroRescueAmount();
        }
        if (amountWei > address(this).balance) {
            revert InsufficientTreasuryBalance(amountWei, address(this).balance);
        }
        emit TreasuryRescued(to, amountWei);
        (bool ok, ) = payable(to).call{value: amountWei}("");
        if (!ok) {
            revert RescueTransferFailed();
        }
    }

    function transferOwnership(
        address newOwner
    ) external onlyOwner nonZeroAddress(newOwner) {
        if (newOwner == s_agentOperator) {
            revert OperatorIsOwner();
        }
        if (s_pendingOwner == newOwner) {
            revert PendingOwnerAlreadySet(newOwner);
        }
        s_pendingOwner = newOwner;
        emit OwnershipTransferStarted(s_owner, newOwner);
    }

    function acceptOwnership() external {
        address pending = s_pendingOwner;
        if (msg.sender != pending) {
            revert NotPendingOwner();
        }
        // The operator may have been rotated onto the pending owner since the transfer started.
        if (pending == s_agentOperator) {
            revert OperatorIsOwner();
        }
        address previous = s_owner;
        s_owner = pending;
        delete s_pendingOwner;
        emit OwnershipTransferred(previous, pending);
    }

    function cancelOwnershipTransfer() external onlyOwner {
        address canceled = s_pendingOwner;
        delete s_pendingOwner;
        emit OwnershipTransferCanceled(msg.sender, canceled);
    }

    // External views

    function owner() external view returns (address) {
        return s_owner;
    }

    function pendingOwner() external view returns (address) {
        return s_pendingOwner;
    }

    function agentOperator() external view returns (address) {
        return s_agentOperator;
    }

    function swapRecipient() external view returns (address) {
        return s_swapRecipient;
    }

    function paused() external view returns (bool) {
        return s_paused;
    }

    function maxTxAmountWei() external view returns (uint256) {
        return s_maxTxAmountWei;
    }

    function dailySpendLimitWei() external view returns (uint256) {
        return s_dailySpendLimitWei;
    }

    function approvalThresholdWei() external view returns (uint256) {
        return s_approvalThresholdWei;
    }

    function maxSlippageBps() external view returns (uint256) {
        return s_maxSlippageBps;
    }

    function isAllowedRouter(address router) external view returns (bool) {
        return s_allowedRouters[router];
    }

    function isAllowedToken(address token) external view returns (bool) {
        return s_allowedTokens[token];
    }

    /// @notice Unix time an approval expires, or 0 if there is none.
    function swapApprovalExpiry(bytes32 actionHash) external view returns (uint256) {
        return s_swapApprovalExpiry[actionHash];
    }

    function currentDay() external view returns (uint256) {
        return s_currentDay;
    }

    function dailySpentWei() external view returns (uint256) {
        return s_dailySpentWei;
    }

    function getCurrentDaySpentWei() public view returns (uint256) {
        uint256 today = block.timestamp / 1 days;
        if (today > s_currentDay) {
            return 0;
        }
        return s_dailySpentWei;
    }

    function getRemainingDailyLimitWei() external view returns (uint256) {
        uint256 spent = getCurrentDaySpentWei();
        if (spent >= s_dailySpendLimitWei) {
            return 0;
        }
        return s_dailySpendLimitWei - spent;
    }

    function approvedActionsCount() external view returns (uint256) {
        return s_approvedActionsCount;
    }

    function rejectedActionsCount() external view returns (uint256) {
        return s_rejectedActionsCount;
    }

    // Internal

    function _rollDay() internal {
        uint256 today = block.timestamp / 1 days;
        if (today > s_currentDay) {
            s_currentDay = today;
            s_dailySpentWei = 0;
        }
    }

    function _evaluateAndRecord(
        address target,
        uint256 amountWei,
        uint256 slippageBps,
        string calldata strategyTag
    ) internal returns (bool allowed, string memory reason) {
        if (bytes(strategyTag).length > MAX_STRATEGY_TAG_LENGTH) {
            revert StrategyTagTooLong();
        }

        _rollDay();

        (allowed, reason) = checkActionPolicy(target, amountWei, slippageBps);

        if (!allowed) {
            s_rejectedActionsCount += 1;
            emit ActionRejected(
                msg.sender,
                target,
                amountWei,
                reason,
                strategyTag
            );
            return (false, reason);
        }

        s_dailySpentWei += amountWei;
        s_approvedActionsCount += 1;

        emit ActionApproved(
            msg.sender,
            target,
            amountWei,
            slippageBps,
            strategyTag
        );
        return (true, "APPROVED");
    }

    /// @dev The whole swap policy as a view, so `previewSwap` and the real call cannot drift apart. Cheap
    ///      checks run first; the router quote (an external call) runs last.
    function _checkSwap(
        address router,
        address[] calldata path,
        uint256 hbarIn,
        uint256 amountOutMin
    ) internal view returns (SwapCheck memory c) {
        if (hbarIn == 0) {
            return _deny(c, "ZERO_AMOUNT");
        }
        if (!s_allowedRouters[router]) {
            return _deny(c, "ROUTER_NOT_ALLOWLISTED");
        }
        if (path.length < 2 || path.length > MAX_PATH_LENGTH) {
            return _deny(c, "INVALID_PATH");
        }
        for (uint256 i = 0; i < path.length; ++i) {
            if (!s_allowedTokens[path[i]]) {
                return _deny(c, "TOKEN_NOT_ALLOWLISTED");
            }
        }
        if (hbarIn > s_maxTxAmountWei) {
            return _deny(c, "EXCEEDS_MAX_TX_CAP");
        }

        c.actionHash = hashSwap(router, path, hbarIn);
        if (hbarIn > s_approvalThresholdWei) {
            c.needsApproval = true;
            uint256 expiry = s_swapApprovalExpiry[c.actionHash];
            if (expiry == 0 || expiry < block.timestamp) {
                return _deny(c, "EXCEEDS_APPROVAL_THRESHOLD");
            }
        }
        if (getCurrentDaySpentWei() + hbarIn > s_dailySpendLimitWei) {
            return _deny(c, "EXCEEDS_DAILY_LIMIT");
        }

        uint256 quote = _quote(router, hbarIn, path);
        if (quote == 0) {
            return _deny(c, "NO_QUOTE");
        }
        c.quoteOut = quote;

        // Round the floor UP so the check can only be stricter than the exact bound.
        uint256 floor = _ceilDiv(quote * (MAX_BPS - s_maxSlippageBps), MAX_BPS);
        if (amountOutMin < floor) {
            return _deny(c, "SLIPPAGE_TOO_HIGH");
        }
        // The quote is read in this transaction, so the router cannot deliver more than it: the swap would revert.
        if (amountOutMin > quote) {
            return _deny(c, "MIN_OUT_ABOVE_QUOTE");
        }

        c.impliedSlippageBps = quote > amountOutMin
            ? ((quote - amountOutMin) * MAX_BPS) / quote
            : 0;
        c.allowed = true;
        c.reason = "APPROVED";
    }

    function _deny(SwapCheck memory c, string memory reason) private pure returns (SwapCheck memory) {
        c.reason = reason;
        return c;
    }

    /// @dev The router's quoted output for `amountIn`, or 0 if it cannot quote (not a router, reverts, odd data).
    function _quote(
        address router,
        uint256 amountIn,
        address[] calldata path
    ) internal view returns (uint256) {
        (bool ok, bytes memory ret) = router.staticcall(
            abi.encodeCall(ISwapRouterV1.getAmountsOut, (amountIn, path))
        );
        if (!ok || ret.length < 128) {
            return 0;
        }
        uint256[] memory amounts = abi.decode(ret, (uint256[]));
        if (amounts.length != path.length) {
            return 0;
        }
        return amounts[amounts.length - 1];
    }

    /// @dev Calls the router with an encoded call the Guard builds itself, then measures what the recipient got.
    function _swap(
        address router,
        address[] calldata path,
        uint256 hbarIn,
        uint256 amountOutMin
    ) private returns (uint256 received) {
        address tokenOut = path[path.length - 1];
        address recipient = s_swapRecipient;
        uint256 balanceBefore = _balanceOf(tokenOut, recipient);

        (bool ok, bytes memory ret) = router.call{value: hbarIn}(
            abi.encodeCall(
                ISwapRouterV1.swapExactETHForTokens,
                (amountOutMin, path, recipient, block.timestamp)
            )
        );
        if (!ok) {
            revert SwapFailed(router, ret);
        }

        uint256 balanceAfter = _balanceOf(tokenOut, recipient);
        received = balanceAfter > balanceBefore ? balanceAfter - balanceBefore : 0;
        if (received < amountOutMin) {
            revert InsufficientOutput(received, amountOutMin);
        }
    }

    function _balanceOf(address token, address account) private view returns (uint256) {
        (bool ok, bytes memory ret) = token.staticcall(
            abi.encodeCall(IBalanceOf.balanceOf, (account))
        );
        if (!ok || ret.length < 32) {
            revert BalanceQueryFailed(token);
        }
        return abi.decode(ret, (uint256));
    }

    function _ceilDiv(uint256 a, uint256 b) private pure returns (uint256) {
        return a == 0 ? 0 : (a - 1) / b + 1;
    }

    function _validatePolicyLimits(
        uint256 maxTxAmountWei_,
        uint256 dailySpendLimitWei_,
        uint256 approvalThresholdWei_,
        uint256 maxSlippageBps_
    ) internal pure {
        if (
            maxTxAmountWei_ == 0 ||
            dailySpendLimitWei_ == 0 ||
            approvalThresholdWei_ == 0 ||
            approvalThresholdWei_ > maxTxAmountWei_ ||
            maxTxAmountWei_ > dailySpendLimitWei_
        ) {
            revert InvalidPolicyLimits();
        }
        if (maxSlippageBps_ == 0 || maxSlippageBps_ > MAX_BPS) {
            revert InvalidSlippageBps(maxSlippageBps_);
        }
    }
}
