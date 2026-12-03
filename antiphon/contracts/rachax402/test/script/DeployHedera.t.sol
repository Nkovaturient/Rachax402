// SPDX-License-Identifier: MIT
pragma solidity 0.8.34;

import {Test} from "forge-std/Test.sol";
import {DeployHedera} from "../../script/DeployHedera.s.sol";
import {AgentIdentityRegistry} from "../../src/AgentIdentityRegistry.sol";
import {AgentReputationRegistry} from "../../src/AgentReputationRegistry.sol";
import {AgentTreasuryGuard} from "../../src/AgentTreasuryGuard.sol";

/// Swaps the script's environment hooks for in-memory maps. Tests never call vm.setEnv, which is
/// process-global and would leak into tests that run in parallel.
contract DeployHederaHarness is DeployHedera {
    mapping(bytes32 => uint256) private s_uints;
    mapping(bytes32 => bool) private s_hasUint;
    mapping(bytes32 => address) private s_addrs;
    mapping(bytes32 => bool) private s_hasAddr;
    mapping(bytes32 => bool) private s_present;

    /// The harness owns, and is the fee recipient of, everything it deploys, so it must accept HBAR.
    receive() external payable {}

    function setUintEnv(string calldata name, uint256 value) external {
        bytes32 key = keccak256(bytes(name));
        s_uints[key] = value;
        s_hasUint[key] = true;
        s_present[key] = true;
    }

    function setAddressEnv(string calldata name, address value) external {
        bytes32 key = keccak256(bytes(name));
        s_addrs[key] = value;
        s_hasAddr[key] = true;
        s_present[key] = true;
    }

    /// Marks a variable as set without a typed value (used for the legacy *_WEI names).
    function setPresentEnv(string calldata name) external {
        s_present[keccak256(bytes(name))] = true;
    }

    function _envUint(string memory name, uint256 fallbackValue) internal view override returns (uint256) {
        bytes32 key = keccak256(bytes(name));
        return s_hasUint[key] ? s_uints[key] : fallbackValue;
    }

    function _envAddress(string memory name, address fallbackValue) internal view override returns (address) {
        bytes32 key = keccak256(bytes(name));
        return s_hasAddr[key] ? s_addrs[key] : fallbackValue;
    }

    function _envExists(string memory name) internal view override returns (bool) {
        return s_present[keccak256(bytes(name))];
    }
}

/// Guards the Hedera deployment config against the unit bug found in the first deployment: the EVM
/// counts tinybars (1 HBAR = 1e8), but the script configured weibars (1 HBAR = 1e18).
contract DeployHederaTest is Test {
    uint256 internal constant HBAR = 1e8; // tinybars
    string internal constant CID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";

    DeployHederaHarness internal h;
    address internal deployer;

    function setUp() public {
        vm.chainId(296);
        h = new DeployHederaHarness();
        deployer = makeAddr("deployer");
    }

    // Defaults

    function test_defaultsAreTinybarScale() public view {
        DeployHedera.Config memory c = h.loadConfig(deployer);
        assertEq(c.registrationFee, HBAR / 100, "0.01 HBAR");
        assertEq(c.minRaterStake, (5 * HBAR) / 100, "0.05 HBAR");
        assertEq(c.maxUniqueRatersPerPeriod, 10);
        assertEq(c.guardMaxTx, 10 * HBAR, "10 HBAR");
        assertEq(c.guardDailyLimit, 50 * HBAR, "50 HBAR");
        assertEq(c.guardApprovalThreshold, 5 * HBAR, "5 HBAR");
        assertEq(c.guardMaxSlippageBps, 200);
        assertEq(c.operator, deployer);
    }

    /// Regression for the original bug: with weibar defaults, registerAgent needed 1e16 tinybars.
    function test_defaultsAreUsableByAOneHbarWallet() public {
        (AgentIdentityRegistry id, AgentReputationRegistry rep,) = h.deploy(h.loadConfig(deployer));

        address agent = makeAddr("agent");
        vm.deal(agent, 1 * HBAR);
        string[] memory tags = new string[](1);
        tags[0] = "csv-analysis";

        uint256 fee = id.registrationFeeWei();
        uint256 stake = rep.minRaterStakeWei();
        vm.startPrank(agent);
        id.registerAgent{value: fee}(CID, tags);
        rep.depositRaterStake{value: stake}();
        vm.stopPrank();

        assertTrue(id.isAgentRegistered(agent));
        assertEq(rep.raterStake(agent), stake);
        assertEq(agent.balance, 1 * HBAR - fee - stake);
        assertLt(fee + stake, HBAR / 10, "onboarding costs under 0.1 HBAR");
    }

    /// Regression: with weibar caps a 6 HBAR spend sailed under the 5 HBAR approval threshold.
    function test_guardCapsBindAtHbarScale() public {
        (,, AgentTreasuryGuard guard) = h.deploy(h.loadConfig(deployer));
        address router = guard.SAUCERSWAP_V1_ROUTER();

        (bool ok, string memory why) = guard.checkActionPolicy(router, 5 * HBAR, 0);
        assertTrue(ok);
        assertEq(why, "APPROVED");

        (ok, why) = guard.checkActionPolicy(router, 5 * HBAR + 1, 0);
        assertFalse(ok);
        assertEq(why, "EXCEEDS_APPROVAL_THRESHOLD");

        (ok, why) = guard.checkActionPolicy(router, 6 * HBAR, 0);
        assertFalse(ok);
        assertEq(why, "EXCEEDS_APPROVAL_THRESHOLD");

        (ok, why) = guard.checkActionPolicy(router, 10 * HBAR + 1, 0);
        assertFalse(ok);
        assertEq(why, "EXCEEDS_MAX_TX_CAP");
    }

    // Input validation

    function test_rejectsTheOldWeibarDefaults() public {
        string[5] memory names = [
            "REGISTRATION_FEE_TINYBARS",
            "MIN_RATER_STAKE_TINYBARS",
            "GUARD_MAX_TX_AMOUNT_TINYBARS",
            "GUARD_DAILY_SPEND_LIMIT_TINYBARS",
            "GUARD_APPROVAL_THRESHOLD_TINYBARS"
        ];
        // Exactly what the first deployment used.
        uint256[5] memory oldValues = [uint256(0.01 ether), 0.05 ether, 10 ether, 50 ether, 5 ether];

        for (uint256 i; i < names.length; ++i) {
            DeployHederaHarness fresh = new DeployHederaHarness();
            fresh.setUintEnv(names[i], oldValues[i]);
            vm.expectRevert(abi.encodeWithSelector(DeployHedera.LooksLikeWeibars.selector, names[i], oldValues[i]));
            fresh.loadConfig(deployer);
        }
    }

    function test_ceilingIsInclusive() public {
        uint256 ceiling = h.MAX_SANE_TINYBARS();
        h.setUintEnv("GUARD_DAILY_SPEND_LIMIT_TINYBARS", ceiling);
        assertEq(h.loadConfig(deployer).guardDailyLimit, ceiling);

        h.setUintEnv("GUARD_DAILY_SPEND_LIMIT_TINYBARS", ceiling + 1);
        vm.expectRevert(
            abi.encodeWithSelector(DeployHedera.LooksLikeWeibars.selector, "GUARD_DAILY_SPEND_LIMIT_TINYBARS", ceiling + 1)
        );
        h.loadConfig(deployer);
    }

    function test_rejectsLegacyGuardWeiNames() public {
        string[3] memory legacy =
            ["GUARD_MAX_TX_AMOUNT_WEI", "GUARD_DAILY_SPEND_LIMIT_WEI", "GUARD_APPROVAL_THRESHOLD_WEI"];
        string[3] memory replacement = [
            "GUARD_MAX_TX_AMOUNT_TINYBARS",
            "GUARD_DAILY_SPEND_LIMIT_TINYBARS",
            "GUARD_APPROVAL_THRESHOLD_TINYBARS"
        ];

        for (uint256 i; i < legacy.length; ++i) {
            DeployHederaHarness fresh = new DeployHederaHarness();
            fresh.setPresentEnv(legacy[i]);
            vm.expectRevert(abi.encodeWithSelector(DeployHedera.LegacyWeiEnv.selector, legacy[i], replacement[i]));
            fresh.loadConfig(deployer);
        }
    }

    /// One .env often serves Base's Deploy.s.sol (real wei) and this script. Those names must not leak in.
    function test_ignoresBaseWeiNames() public {
        h.setUintEnv("REGISTRATION_FEE_WEI", 0.001 ether);
        h.setUintEnv("MIN_RATER_STAKE_WEI", 0.01 ether);

        DeployHedera.Config memory c = h.loadConfig(deployer);
        assertEq(c.registrationFee, HBAR / 100);
        assertEq(c.minRaterStake, (5 * HBAR) / 100);
    }

    function test_operatorDefaultsToDeployerAndCanBeOverridden() public {
        assertEq(h.loadConfig(deployer).operator, deployer);

        address agentA = makeAddr("agentA");
        h.setAddressEnv("AGENT_OPERATOR_ADDRESS", agentA);
        assertEq(h.loadConfig(deployer).operator, agentA);
    }

    function test_rejectsNonHederaChains() public {
        vm.chainId(8453); // Base
        vm.expectRevert(abi.encodeWithSelector(DeployHedera.UnsupportedChain.selector, uint256(8453)));
        h.loadConfig(deployer);

        DeployHedera.Config memory c;
        c.operator = deployer;
        vm.expectRevert(abi.encodeWithSelector(DeployHedera.UnsupportedChain.selector, uint256(8453)));
        h.deploy(c);
    }

    // Wiring

    function test_testnetWiring() public {
        DeployHedera.Config memory c = h.loadConfig(deployer);
        (AgentIdentityRegistry id, AgentReputationRegistry rep, AgentTreasuryGuard guard) = h.deploy(c);

        assertEq(id.reputationRegistry(), address(rep));
        assertEq(id.registrationFeeWei(), c.registrationFee);
        assertEq(rep.minRaterStakeWei(), c.minRaterStake);
        assertEq(rep.maxUniqueRatersPerTargetPeriod(), c.maxUniqueRatersPerPeriod);

        assertEq(guard.agentOperator(), deployer);
        assertEq(guard.maxTxAmountWei(), c.guardMaxTx);
        assertEq(guard.dailySpendLimitWei(), c.guardDailyLimit);
        assertEq(guard.approvalThresholdWei(), c.guardApprovalThreshold);
        assertEq(guard.maxSlippageBps(), c.guardMaxSlippageBps);

        assertTrue(guard.isAllowedRouter(guard.SAUCERSWAP_V1_ROUTER()));
        assertTrue(guard.isAllowedRouter(guard.SAUCERSWAP_V2_ROUTER()));
        assertTrue(guard.isAllowedRouter(guard.WHBAR_TOKEN()));
        assertTrue(guard.isAllowedRouter(h.HEDERA_TESTNET_USDC()));
        assertFalse(guard.isAllowedRouter(h.HEDERA_MAINNET_USDC()));

        // One owner for all three contracts, and the public handles match what was returned.
        assertEq(id.owner(), address(h));
        assertEq(rep.owner(), address(h));
        assertEq(guard.owner(), address(h));
        assertEq(address(h.identityRegistry()), address(id));
        assertEq(address(h.reputationRegistry()), address(rep));
        assertEq(address(h.treasuryGuard()), address(guard));
    }

    function test_mainnetWiring() public {
        vm.chainId(295);
        (,, AgentTreasuryGuard guard) = h.deploy(h.loadConfig(deployer));

        assertTrue(guard.isAllowedRouter(h.HEDERA_MAINNET_USDC()));
        assertFalse(guard.isAllowedRouter(h.HEDERA_TESTNET_USDC()));
        assertTrue(guard.isAllowedRouter(guard.SAUCERSWAP_V1_ROUTER()));
    }
}
