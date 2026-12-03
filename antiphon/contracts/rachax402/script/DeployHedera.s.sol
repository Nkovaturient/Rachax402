// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Script, console} from "forge-std/Script.sol";
import {AgentIdentityRegistry} from "../src/AgentIdentityRegistry.sol";
import {AgentReputationRegistry} from "../src/AgentReputationRegistry.sol";
import {AgentTreasuryGuard} from "../src/AgentTreasuryGuard.sol";

/**
 * @title DeployHedera
 * @notice Deploys AgentIdentityRegistry, AgentReputationRegistry and AgentTreasuryGuard to Hedera
 *         Testnet (chain 296) or Mainnet (chain 295), configures fees, stakes and guard limits,
 *         and allowlists the SaucerSwap V1/V2 routers, WHBAR and HTS USDC.
 *
 * @dev UNITS. Inside the Hedera EVM, `msg.value` and `address.balance` are TINYBARS (1 HBAR = 1e8).
 *      Only the JSON-RPC relay (Hashio) speaks weibars (1e18) and divides by 1e10 on the way in.
 *      The contracts keep their legacy `*Wei` names; on Hedera every such value is tinybars.
 *      The first deployment configured weibar-scale values (0.01 ether = 1e16 tinybars =
 *      100,000,000 HBAR), so registration and rating could never be paid and the guard caps never
 *      bound. Every amount here is therefore tinybars, and weibar-scale input is rejected.
 */
contract DeployHedera is Script {
    uint256 public constant HEDERA_MAINNET_CHAIN_ID = 295;
    uint256 public constant HEDERA_TESTNET_CHAIN_ID = 296;

    // HTS USDC EVM aliases: 0.0.429274 on testnet (the x402 / Blocky402 token), 0.0.456858 on mainnet.
    address public constant HEDERA_TESTNET_USDC = 0x0000000000000000000000000000000000068cDa;
    address public constant HEDERA_MAINNET_USDC = 0x000000000000000000000000000000000006f89a;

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

    struct Config {
        uint256 registrationFee; // tinybars, paid with registerAgent
        uint256 minRaterStake; // tinybars, locked to be allowed to rate
        uint256 maxUniqueRatersPerPeriod;
        uint256 guardMaxTx; // tinybars
        uint256 guardDailyLimit; // tinybars per UTC day
        uint256 guardApprovalThreshold; // tinybars
        uint256 guardMaxSlippageBps;
        address operator; // the guard's agent operator
    }

    AgentIdentityRegistry public identityRegistry;
    AgentReputationRegistry public reputationRegistry;
    AgentTreasuryGuard public treasuryGuard;

    function run() external {
        Config memory cfg = loadConfig(msg.sender);

        vm.startBroadcast();
        deploy(cfg);
        vm.stopBroadcast();
    }

    /// @notice Reads and validates the deployment config from the environment.
    /// @param deployer Default guard operator when AGENT_OPERATOR_ADDRESS is unset.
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
        cfg.operator = _envAddress("AGENT_OPERATOR_ADDRESS", deployer);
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

        treasuryGuard = new AgentTreasuryGuard(
            cfg.operator,
            cfg.guardMaxTx,
            cfg.guardDailyLimit,
            cfg.guardApprovalThreshold,
            cfg.guardMaxSlippageBps
        );
        console.log("AgentTreasuryGuard deployed at:", address(treasuryGuard));

        // Allowlist the canonical Hedera DeFi targets: SaucerSwap V1 and V2 routers, WHBAR, and HTS USDC.
        treasuryGuard.setAllowedRouter(treasuryGuard.SAUCERSWAP_V1_ROUTER(), true);
        treasuryGuard.setAllowedRouter(treasuryGuard.SAUCERSWAP_V2_ROUTER(), true);
        treasuryGuard.setAllowedRouter(treasuryGuard.WHBAR_TOKEN(), true);
        treasuryGuard.setAllowedRouter(
            block.chainid == HEDERA_MAINNET_CHAIN_ID ? HEDERA_MAINNET_USDC : HEDERA_TESTNET_USDC,
            true
        );

        console.log("Chain ID:", block.chainid);
        console.log("registrationFee (tinybars):", cfg.registrationFee);
        console.log("minRaterStake (tinybars):", cfg.minRaterStake);
        console.log("maxUniqueRatersPerPeriod:", cfg.maxUniqueRatersPerPeriod);
        console.log("guard operator:", cfg.operator);
        console.log("guard maxTx (tinybars):", cfg.guardMaxTx);
        console.log("guard dailyLimit (tinybars):", cfg.guardDailyLimit);
        console.log("guard approvalThreshold (tinybars):", cfg.guardApprovalThreshold);
        console.log("guard maxSlippageBps:", cfg.guardMaxSlippageBps);

        return (identityRegistry, reputationRegistry, treasuryGuard);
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
