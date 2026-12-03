// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Script, console} from "forge-std/Script.sol";
import {AgentIdentityRegistry} from "../src/AgentIdentityRegistry.sol";
import {AgentReputationRegistry} from "../src/AgentReputationRegistry.sol";
import {AgentTreasuryGuard} from "../src/AgentTreasuryGuard.sol";

/**
 * @title DeployHedera
 * @notice Deploys AgentIdentityRegistry, AgentReputationRegistry and AgentTreasuryGuard to Hedera Testnet
 *         (chain 296) or Mainnet (chain 295), configures fees, stakes and guard limits, and allowlists the
 *         SaucerSwap V1 router plus the tokens a guarded swap may touch (WHBAR and USDC).
 *
 * @dev UNITS. Inside the Hedera EVM, `msg.value` and `address.balance` are TINYBARS (1 HBAR = 1e8).
 *      Only the JSON-RPC relay (Hashio) speaks weibars (1e18) and divides by 1e10 on the way in.
 *      The contracts keep their legacy `*Wei` names; on Hedera every such value is tinybars.
 *      The first deployment configured weibar-scale values (0.01 ether = 1e16 tinybars =
 *      100,000,000 HBAR), so registration and rating could never be paid and the guard caps never
 *      bound. Every amount here is therefore tinybars, and weibar-scale input is rejected.
 *
 *      ROLES. The deployer becomes the owner of everything. The Guard's operator is the agent's hot key
 *      (`AGENT_OPERATOR_ADDRESS`, required) and must be a DIFFERENT address: the agent trades, the owner
 *      administers, and the Guard enforces that they never overlap. Set `GUARD_OWNER_ADDRESS` to hand the
 *      Guard to a multisig (two-step: it must call `acceptOwnership`).
 *
 *      ENTRY POINTS. `run()` deploys all three contracts. `runGuardOnly()` deploys just the Guard (it does not
 *      depend on the registries), so a Guard change never resets registrations:
 *      `forge script script/DeployHedera.s.sol:DeployHedera --sig "runGuardOnly()" ...`
 */
contract DeployHedera is Script {
    uint256 public constant HEDERA_MAINNET_CHAIN_ID = 295;
    uint256 public constant HEDERA_TESTNET_CHAIN_ID = 296;

    // SaucerSwap V1 router and the tokens a guarded swap may use, as EVM aliases of Hedera ids. Checked
    // against the Mirror Nodes on 2026-12-03: both routers expose getAmountsOut and swapExactETHForTokens,
    // and the testnet router quoted WHBAR -> 0.0.5449. The same numbers mean different things on the two
    // networks (on mainnet 0.0.19264 and 0.0.1414040 are plain ED25519 accounts), so ids are chosen by
    // chain id and never shared.
    //   testnet: router 0.0.19264,   WHBAR 0.0.15058,   USDC 0.0.5449   (the token in SaucerSwap's testnet
    //            pools; the x402 USDC 0.0.429274 has no pool)
    //   mainnet: router 0.0.3045981, WHBAR 0.0.1456986, USDC 0.0.456858
    address public constant TESTNET_SWAP_ROUTER = 0x0000000000000000000000000000000000004b40;
    address public constant TESTNET_WHBAR = 0x0000000000000000000000000000000000003aD2;
    address public constant TESTNET_SWAP_USDC = 0x0000000000000000000000000000000000001549;
    address public constant MAINNET_SWAP_ROUTER = 0x00000000000000000000000000000000002E7A5D;
    address public constant MAINNET_WHBAR = 0x0000000000000000000000000000000000163B5a;
    address public constant MAINNET_SWAP_USDC = 0x000000000000000000000000000000000006f89a;

    uint256 public constant TINYBARS_PER_HBAR = 1e8;
    /// @dev Anything above 1,000,000 HBAR is treated as a weibar value passed by mistake.
    uint256 public constant MAX_SANE_TINYBARS = 1_000_000 * TINYBARS_PER_HBAR;

    // Defaults, all in tinybars.
    uint256 public constant DEFAULT_REGISTRATION_FEE = TINYBARS_PER_HBAR / 100; // 0.01 HBAR
    uint256 public constant DEFAULT_MIN_RATER_STAKE = (TINYBARS_PER_HBAR * 5) / 100; // 0.05 HBAR
    uint256 public constant DEFAULT_MAX_UNIQUE_RATERS_PER_PERIOD = 10;
    uint256 public constant DEFAULT_GUARD_MAX_TX = 10 * TINYBARS_PER_HBAR; // 10 HBAR per transaction
    uint256 public constant DEFAULT_GUARD_DAILY_LIMIT = 50 * TINYBARS_PER_HBAR; // 50 HBAR per UTC day
    uint256 public constant DEFAULT_GUARD_APPROVAL_THRESHOLD = 5 * TINYBARS_PER_HBAR; // above 5 HBAR needs approval
    uint256 public constant DEFAULT_GUARD_MAX_SLIPPAGE_BPS = 200; // 2.00%

    error UnsupportedChain(uint256 chainId);
    error LegacyWeiEnv(string name, string replacement);
    error LooksLikeWeibars(string name, uint256 value);
    /// @dev AGENT_OPERATOR_ADDRESS is unset. There is no default: defaulting to the deployer made the agent
    ///      the owner of its own limits.
    error MissingOperator();
    /// @dev The operator equals the deployer (the owner), or the Guard owner handed to the operator.
    error OperatorIsOwner(address operator);

    struct Config {
        uint256 registrationFee; // tinybars, paid with registerAgent
        uint256 minRaterStake; // tinybars, locked to be allowed to rate
        uint256 maxUniqueRatersPerPeriod;
        uint256 guardMaxTx; // tinybars
        uint256 guardDailyLimit; // tinybars per UTC day
        uint256 guardApprovalThreshold; // tinybars
        uint256 guardMaxSlippageBps;
        address operator; // the Guard's agent operator; never the deployer
        address swapRecipient; // where swapped tokens land; zero keeps the Guard's default (the deployer)
        address guardOwner; // zero keeps the deployer as owner; otherwise a two-step hand-off is started
    }

    AgentIdentityRegistry public identityRegistry;
    AgentReputationRegistry public reputationRegistry;
    AgentTreasuryGuard public treasuryGuard;

    /// @notice Deploys the two registries and the Guard.
    function run() external {
        vm.startBroadcast();
        Config memory cfg = loadConfig(_broadcaster());
        deploy(cfg);
        vm.stopBroadcast();
    }

    /// @notice Deploys only the Guard. The registries, and the registrations in them, are left alone.
    function runGuardOnly() external {
        vm.startBroadcast();
        Config memory cfg = loadConfig(_broadcaster());
        deployGuard(cfg);
        vm.stopBroadcast();
    }

    /// @notice Reads and validates the deployment config from the environment.
    /// @param deployer The address that will own the contracts; the operator must differ from it.
    function loadConfig(address deployer) public view returns (Config memory cfg) {
        _requireHederaChain();

        // The three guard limits exist only for Hedera, so a leftover weibar-scale value must fail loudly.
        _rejectLegacy("GUARD_MAX_TX_AMOUNT_WEI", "GUARD_MAX_TX_AMOUNT_TINYBARS");
        _rejectLegacy("GUARD_DAILY_SPEND_LIMIT_WEI", "GUARD_DAILY_SPEND_LIMIT_TINYBARS");
        _rejectLegacy("GUARD_APPROVAL_THRESHOLD_WEI", "GUARD_APPROVAL_THRESHOLD_TINYBARS");
        // REGISTRATION_FEE_WEI and MIN_RATER_STAKE_WEI are NOT read here: Base's Deploy.s.sol owns those
        // names (genuine wei), and one .env often serves both scripts.

        cfg.registrationFee = _tinybars("REGISTRATION_FEE_TINYBARS", DEFAULT_REGISTRATION_FEE);
        cfg.minRaterStake = _tinybars("MIN_RATER_STAKE_TINYBARS", DEFAULT_MIN_RATER_STAKE);
        cfg.maxUniqueRatersPerPeriod = _envUint("MAX_UNIQUE_RATERS_PER_PERIOD", DEFAULT_MAX_UNIQUE_RATERS_PER_PERIOD);
        cfg.guardMaxTx = _tinybars("GUARD_MAX_TX_AMOUNT_TINYBARS", DEFAULT_GUARD_MAX_TX);
        cfg.guardDailyLimit = _tinybars("GUARD_DAILY_SPEND_LIMIT_TINYBARS", DEFAULT_GUARD_DAILY_LIMIT);
        cfg.guardApprovalThreshold = _tinybars("GUARD_APPROVAL_THRESHOLD_TINYBARS", DEFAULT_GUARD_APPROVAL_THRESHOLD);
        cfg.guardMaxSlippageBps = _envUint("GUARD_MAX_SLIPPAGE_BPS", DEFAULT_GUARD_MAX_SLIPPAGE_BPS);

        cfg.operator = _envAddress("AGENT_OPERATOR_ADDRESS", address(0));
        if (cfg.operator == address(0)) revert MissingOperator();
        if (cfg.operator == deployer) revert OperatorIsOwner(cfg.operator);

        cfg.swapRecipient = _envAddress("GUARD_SWAP_RECIPIENT", address(0));
        cfg.guardOwner = _envAddress("GUARD_OWNER_ADDRESS", address(0));
        if (cfg.guardOwner != address(0) && cfg.guardOwner == cfg.operator) revert OperatorIsOwner(cfg.operator);
    }

    /// @notice Deploys and configures everything. Public so tests can run it without broadcasting.
    function deploy(Config memory cfg)
        public
        returns (AgentIdentityRegistry, AgentReputationRegistry, AgentTreasuryGuard)
    {
        _requireHederaChain();

        identityRegistry = new AgentIdentityRegistry();
        console.log("AgentIdentityRegistry deployed at:", address(identityRegistry));

        reputationRegistry = new AgentReputationRegistry(address(identityRegistry));
        console.log("AgentReputationRegistry deployed at:", address(reputationRegistry));

        identityRegistry.setRegistrationFeeWei(cfg.registrationFee);
        identityRegistry.setReputationRegistry(address(reputationRegistry));
        reputationRegistry.setMinRaterStakeWei(cfg.minRaterStake);
        reputationRegistry.setMaxUniqueRatersPerTargetPeriod(cfg.maxUniqueRatersPerPeriod);

        deployGuard(cfg);

        console.log("registrationFee (tinybars):", cfg.registrationFee);
        console.log("minRaterStake (tinybars):", cfg.minRaterStake);
        console.log("maxUniqueRatersPerPeriod:", cfg.maxUniqueRatersPerPeriod);

        return (identityRegistry, reputationRegistry, treasuryGuard);
    }

    /// @notice Deploys and configures the Guard alone: allowlists the chain's SaucerSwap V1 router (a router)
    ///         and WHBAR and USDC (tokens), then applies the optional recipient and owner hand-off.
    function deployGuard(Config memory cfg) public returns (AgentTreasuryGuard) {
        _requireHederaChain();

        treasuryGuard = new AgentTreasuryGuard(
            cfg.operator,
            cfg.guardMaxTx,
            cfg.guardDailyLimit,
            cfg.guardApprovalThreshold,
            cfg.guardMaxSlippageBps
        );
        console.log("AgentTreasuryGuard deployed at:", address(treasuryGuard));

        (address router, address whbar, address usdc) = _swapTargets();
        treasuryGuard.setAllowedRouter(router, true);
        treasuryGuard.setAllowedToken(whbar, true);
        treasuryGuard.setAllowedToken(usdc, true);
        if (cfg.swapRecipient != address(0)) treasuryGuard.setSwapRecipient(cfg.swapRecipient);
        // Last: the transfer is two-step, so the deployer stays owner until the new owner accepts.
        if (cfg.guardOwner != address(0)) treasuryGuard.transferOwnership(cfg.guardOwner);

        console.log("Chain ID:", block.chainid);
        console.log("guard owner:", treasuryGuard.owner());
        console.log("guard pending owner:", treasuryGuard.pendingOwner());
        console.log("guard operator:", cfg.operator);
        console.log("guard swap recipient:", treasuryGuard.swapRecipient());
        console.log("guard router:", router);
        console.log("guard tokens (WHBAR, USDC):", whbar, usdc);
        console.log("guard maxTx (tinybars):", cfg.guardMaxTx);
        console.log("guard dailyLimit (tinybars):", cfg.guardDailyLimit);
        console.log("guard approvalThreshold (tinybars):", cfg.guardApprovalThreshold);
        console.log("guard maxSlippageBps:", cfg.guardMaxSlippageBps);
        console.log("Fund the guard with HBAR before use; it holds nothing after deployment.");

        return treasuryGuard;
    }

    // Environment hooks. Tests override these, so they never have to mutate the shared process environment.

    function _envUint(string memory name, uint256 fallbackValue) internal view virtual returns (uint256) {
        return vm.envOr(name, fallbackValue);
    }

    function _envAddress(string memory name, address fallbackValue) internal view virtual returns (address) {
        return vm.envOr(name, fallbackValue);
    }

    function _envExists(string memory name) internal view virtual returns (bool) {
        return vm.envExists(name);
    }

    /// @dev Inside `startBroadcast` this is the key that signs, which is the account that will own the contracts.
    function _broadcaster() internal view returns (address sender) {
        (, sender,) = vm.readCallers();
    }

    function _swapTargets() internal view returns (address router, address whbar, address usdc) {
        if (block.chainid == HEDERA_MAINNET_CHAIN_ID) {
            return (MAINNET_SWAP_ROUTER, MAINNET_WHBAR, MAINNET_SWAP_USDC);
        }
        return (TESTNET_SWAP_ROUTER, TESTNET_WHBAR, TESTNET_SWAP_USDC);
    }

    function _tinybars(string memory name, uint256 fallbackValue) internal view returns (uint256 value) {
        value = _envUint(name, fallbackValue);
        if (value > MAX_SANE_TINYBARS) revert LooksLikeWeibars(name, value);
    }

    function _rejectLegacy(string memory legacy, string memory replacement) internal view {
        if (_envExists(legacy)) revert LegacyWeiEnv(legacy, replacement);
    }

    function _requireHederaChain() internal view {
        if (block.chainid != HEDERA_MAINNET_CHAIN_ID && block.chainid != HEDERA_TESTNET_CHAIN_ID) {
            revert UnsupportedChain(block.chainid);
        }
    }
}
