// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

/**
 * @title AgentTreasuryGuard Contract
 * @author Rachax402
 * @dev On-chain treasury and DeFi execution policy guardrail for autonomous agents on Hedera.
 *      Enforces per-transaction spend caps, human-approval thresholds, rolling UTC-day spend limits,
 *      slippage bounds, and target router allowlists (e.g., SaucerSwap V1/V2 and WHBAR).
 * @notice Provides both `evaluateAndRecordAction` (which records `ActionApproved` or `ActionRejected`
 *         on-chain with status SUCCESS so off-chain/HCS audit trails and HashScan explorers can inspect
 *         rejected attempts) and `executeGuarded` (which strictly reverts on policy violations before
 *         forwarding value and calldata to an allowlisted router).
 */
contract AgentTreasuryGuard {
    // Errors
    error NotOwner();
    error NotAuthorizedOperator(address caller);
    error NotPendingOwner();
    error PendingOwnerAlreadySet(address pendingOwner);
    error EnforcedPause();
    error InvalidAddress();
    error InvalidPolicyLimits();
    error InvalidSlippageBps(uint256 slippageBps);
    error StrategyTagTooLong();
    error PolicyViolation(string reason, address target, uint256 amountWei);
    error InsufficientTreasuryBalance(uint256 required, uint256 available);
    error GuardedCallFailed(address target, bytes returnData);
    error RescueTransferFailed();
    error ZeroRescueAmount();
    error ReentrancyGuardReentrantCall();

    // Constants
    uint256 public constant MAX_BPS = 10_000;
    uint256 public constant MAX_STRATEGY_TAG_LENGTH = 128;

    // Hedera Canonical DeFi Targets (Testnet & Mainnet EVM addresses)
    /// @dev SaucerSwap V1 Router (Hedera 0.0.19264)
    address public constant SAUCERSWAP_V1_ROUTER = 0x0000000000000000000000000000000000004b40;
    /// @dev SaucerSwap V2 SwapRouter (Hedera 0.0.1414040)
    address public constant SAUCERSWAP_V2_ROUTER = 0x0000000000000000000000000000000000159398;
    /// @dev Wrapped HBAR (WHBAR) contract (Hedera 0.0.15058)
    address public constant WHBAR_TOKEN = 0x0000000000000000000000000000000000003aD2;

    // State Variables
    address private s_owner;
    address private s_pendingOwner;
    address private s_agentOperator;
    bool private s_paused;
    uint256 private s_unlocked;

    /// @dev Maximum allowed value per single DeFi action (in weibars / wei).
    uint256 private s_maxTxAmountWei;

    /// @dev Maximum cumulative spend per UTC day (in weibars / wei).
    uint256 private s_dailySpendLimitWei;

    /// @dev Autonomous spend ceiling above which human/multisig approval is required (in weibars / wei).
    uint256 private s_approvalThresholdWei;

    /// @dev Maximum slippage tolerance in basis points (e.g. 100 = 1.00%, 500 = 5.00%).
    uint256 private s_maxSlippageBps;

    /// @dev Allowlisted DeFi target contracts/routers.
    mapping(address => bool) private s_allowedRouters;

    /// @dev Current UTC day index (`block.timestamp / 1 days`).
    uint256 private s_currentDay;

    /// @dev Cumulative approved spend in the current UTC day (in weibars / wei).
    uint256 private s_dailySpentWei;

    /// @dev Total count of approved actions (telemetry).
    uint256 private s_approvedActionsCount;

    /// @dev Total count of rejected actions (telemetry).
    uint256 private s_rejectedActionsCount;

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
    event ActionExecuted(
        address indexed operator,
        address indexed target,
        uint256 valueWei,
        uint256 slippageBps,
        string strategyTag,
        bytes returnData
    );
    event PolicyLimitsUpdated(
        uint256 maxTxAmountWei,
        uint256 dailySpendLimitWei,
        uint256 approvalThresholdWei,
        uint256 maxSlippageBps
    );
    event AllowedRouterUpdated(address indexed router, bool allowed);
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

    modifier onlyAuthorizedOperator() {
        if (msg.sender != s_agentOperator && msg.sender != s_owner) {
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

    constructor(
        address agentOperator_,
        uint256 maxTxAmountWei_,
        uint256 dailySpendLimitWei_,
        uint256 approvalThresholdWei_,
        uint256 maxSlippageBps_
    ) nonZeroAddress(agentOperator_) {
        _validatePolicyLimits(
            maxTxAmountWei_,
            dailySpendLimitWei_,
            approvalThresholdWei_,
            maxSlippageBps_
        );

        s_owner = msg.sender;
        s_agentOperator = agentOperator_;
        s_unlocked = 1;

        s_maxTxAmountWei = maxTxAmountWei_;
        s_dailySpendLimitWei = dailySpendLimitWei_;
        s_approvalThresholdWei = approvalThresholdWei_;
        s_maxSlippageBps = maxSlippageBps_;
        s_currentDay = block.timestamp / 1 days;

        emit AgentOperatorUpdated(address(0), agentOperator_);
        emit PolicyLimitsUpdated(
            maxTxAmountWei_,
            dailySpendLimitWei_,
            approvalThresholdWei_,
            maxSlippageBps_
        );
    }

    receive() external payable {
        emit TreasuryFunded(msg.sender, msg.value, address(this).balance);
    }

    // Core Policy Evaluation & Execution Functions

    /**
     * @dev Evaluates a proposed DeFi action against all treasury guardrails and records the result on-chain.
     *      Does NOT revert on policy violation so that rejected actions are permanently recorded in
     *      transaction logs (`ActionRejected`) on HashScan for verifiable auditability.
     * @param target Target DeFi router or contract address
     * @param amountWei Proposed spend amount in weibars / wei
     * @param slippageBps Proposed slippage tolerance in basis points
     * @param strategyTag Short identifier for the strategy (e.g. "SAUCERSWAP_DCA_HBAR_USDC")
     * @return allowed True if all policy checks passed, false otherwise
     * @return reason `"APPROVED"` when allowed, or the specific rejection code when blocked
     */
    function evaluateAndRecordAction(
        address target,
        uint256 amountWei,
        uint256 slippageBps,
        string calldata strategyTag
    )
        external
        whenNotPaused
        onlyAuthorizedOperator
        returns (bool allowed, string memory reason)
    {
        return _evaluateAndRecord(target, amountWei, slippageBps, strategyTag);
    }

    /**
     * @dev Strictly enforces treasury guardrails and forwards `valueWei` + `data` to `target` when approved.
     *      Reverts with `PolicyViolation` if any guardrail check fails.
     * @param target Allowlisted router or contract to call
     * @param valueWei Amount of native HBAR (in weibars / wei) to forward
     * @param slippageBps Proposed slippage tolerance in basis points
     * @param data Encoded calldata for `target`
     * @param strategyTag Short identifier for the strategy
     * @return returnData Raw bytes returned by `target`
     */
    function executeGuarded(
        address target,
        uint256 valueWei,
        uint256 slippageBps,
        bytes calldata data,
        string calldata strategyTag
    )
        external
        payable
        whenNotPaused
        onlyAuthorizedOperator
        nonReentrant
        returns (bytes memory returnData)
    {
        (bool allowed, string memory reason) = _evaluateAndRecord(
            target,
            valueWei,
            slippageBps,
            strategyTag
        );
        if (!allowed) {
            revert PolicyViolation(reason, target, valueWei);
        }

        if (address(this).balance < valueWei) {
            revert InsufficientTreasuryBalance(valueWei, address(this).balance);
        }

        (bool ok, bytes memory ret) = target.call{value: valueWei}(data);
        if (!ok) {
            revert GuardedCallFailed(target, ret);
        }

        emit ActionExecuted(
            msg.sender,
            target,
            valueWei,
            slippageBps,
            strategyTag,
            ret
        );
        return ret;
    }

    /**
     * @dev Read-only policy check for off-chain simulation prior to broadcasting.
     */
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

    // Admin Configuration Functions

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

    function setAllowedRouter(
        address router,
        bool allowed
    ) external onlyOwner nonZeroAddress(router) {
        s_allowedRouters[router] = allowed;
        emit AllowedRouterUpdated(router, allowed);
    }

    function setAgentOperator(
        address newOperator
    ) external onlyOwner nonZeroAddress(newOperator) {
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

    // External View Functions

    function owner() external view returns (address) {
        return s_owner;
    }

    function pendingOwner() external view returns (address) {
        return s_pendingOwner;
    }

    function agentOperator() external view returns (address) {
        return s_agentOperator;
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

    // Internal Functions

    function _evaluateAndRecord(
        address target,
        uint256 amountWei,
        uint256 slippageBps,
        string calldata strategyTag
    ) internal returns (bool allowed, string memory reason) {
        if (bytes(strategyTag).length > MAX_STRATEGY_TAG_LENGTH) {
            revert StrategyTagTooLong();
        }

        uint256 today = block.timestamp / 1 days;
        if (today > s_currentDay) {
            s_currentDay = today;
            s_dailySpentWei = 0;
        }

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
