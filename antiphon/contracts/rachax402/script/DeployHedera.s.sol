// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Script, console} from "forge-std/Script.sol";
import {AgentIdentityRegistry} from "../src/AgentIdentityRegistry.sol";
import {AgentReputationRegistry} from "../src/AgentReputationRegistry.sol";
import {AgentTreasuryGuard} from "../src/AgentTreasuryGuard.sol";

/**
 * @title DeployHedera
 * @notice Deploys AgentIdentityRegistry, AgentReputationRegistry, and AgentTreasuryGuard
 *         to Hedera Testnet (Chain ID 296) or Hedera Mainnet (Chain ID 295), configures
 *         protocol fees/stakes, and allowlists SaucerSwap V1/V2 + WHBAR routers.
 */
contract DeployHedera is Script {
    uint256 public constant HEDERA_MAINNET_CHAIN_ID = 295;
    uint256 public constant HEDERA_TESTNET_CHAIN_ID = 296;

    // Hedera Testnet / Mainnet HTS USDC EVM aliases (0.0.429274 Testnet / 0.0.456858 Mainnet)
    address public constant HEDERA_TESTNET_USDC = 0x0000000000000000000000000000000000068cDa;
    address public constant HEDERA_MAINNET_USDC = 0x000000000000000000000000000000000006f89a;

    AgentIdentityRegistry public identityRegistry;
    AgentReputationRegistry public reputationRegistry;
    AgentTreasuryGuard public treasuryGuard;

    function run() external {
        // Note: On Hedera JSON-RPC Relay (Hashio), msg.value in EVM calls is denominated in weibars (1e18 = 1 HBAR).
        uint256 registrationFeeWei = vm.envOr(
            "REGISTRATION_FEE_WEI",
            uint256(0.01 ether) // 0.01 HBAR default
        );
        uint256 minRaterStakeWei = vm.envOr(
            "MIN_RATER_STAKE_WEI",
            uint256(0.05 ether) // 0.05 HBAR default
        );
        uint256 maxUniqueRatersPerPeriod = vm.envOr(
            "MAX_UNIQUE_RATERS_PER_PERIOD",
            uint256(10)
        );

        // AgentTreasuryGuard defaults (in weibars: 1 ether = 1 HBAR on Hashio JSON-RPC)
        uint256 maxTxAmountWei = vm.envOr(
            "GUARD_MAX_TX_AMOUNT_WEI",
            uint256(10 ether) // 10 HBAR max per tx
        );
        uint256 dailySpendLimitWei = vm.envOr(
            "GUARD_DAILY_SPEND_LIMIT_WEI",
            uint256(50 ether) // 50 HBAR per UTC day
        );
        uint256 approvalThresholdWei = vm.envOr(
            "GUARD_APPROVAL_THRESHOLD_WEI",
            uint256(5 ether) // > 5 HBAR requires human/owner approval
        );
        uint256 maxSlippageBps = vm.envOr(
            "GUARD_MAX_SLIPPAGE_BPS",
            uint256(200) // 2.00% max slippage
        );

        vm.startBroadcast();

        address deployerOperator = vm.envOr("AGENT_OPERATOR_ADDRESS", msg.sender);

        identityRegistry = new AgentIdentityRegistry();
        console.log("AgentIdentityRegistry deployed at:", address(identityRegistry));

        reputationRegistry = new AgentReputationRegistry(address(identityRegistry));
        console.log("AgentReputationRegistry deployed at:", address(reputationRegistry));

        identityRegistry.setRegistrationFeeWei(registrationFeeWei);
        identityRegistry.setReputationRegistry(address(reputationRegistry));
        reputationRegistry.setMinRaterStakeWei(minRaterStakeWei);
        reputationRegistry.setMaxUniqueRatersPerTargetPeriod(maxUniqueRatersPerPeriod);

        treasuryGuard = new AgentTreasuryGuard(
            deployerOperator,
            maxTxAmountWei,
            dailySpendLimitWei,
            approvalThresholdWei,
            maxSlippageBps
        );
        console.log("AgentTreasuryGuard deployed at:", address(treasuryGuard));

        // Allowlist canonical Hedera DeFi routers (SaucerSwap V1, SaucerSwap V2, WHBAR, and HTS USDC)
        treasuryGuard.setAllowedRouter(treasuryGuard.SAUCERSWAP_V1_ROUTER(), true);
        treasuryGuard.setAllowedRouter(treasuryGuard.SAUCERSWAP_V2_ROUTER(), true);
        treasuryGuard.setAllowedRouter(treasuryGuard.WHBAR_TOKEN(), true);

        if (block.chainid == HEDERA_MAINNET_CHAIN_ID) {
            treasuryGuard.setAllowedRouter(HEDERA_MAINNET_USDC, true);
        } else {
            treasuryGuard.setAllowedRouter(HEDERA_TESTNET_USDC, true);
        }

        console.log("Chain ID:", block.chainid);
        console.log("Configured registrationFeeWei:", registrationFeeWei);
        console.log("Configured minRaterStakeWei:", minRaterStakeWei);
        console.log("Configured maxUniqueRatersPerPeriod:", maxUniqueRatersPerPeriod);
        console.log("Configured guard operator:", deployerOperator);
        console.log("Configured guard maxTxAmountWei:", maxTxAmountWei);
        console.log("Configured guard dailySpendLimitWei:", dailySpendLimitWei);
        console.log("Configured guard approvalThresholdWei:", approvalThresholdWei);
        console.log("Configured guard maxSlippageBps:", maxSlippageBps);

        vm.stopBroadcast();
    }
}
