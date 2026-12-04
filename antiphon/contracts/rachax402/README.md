# Getting Started


## File and Folder structure

`/src/AgentIdentityRegistry.sol` - contract that allows agents to register with their agent card CIDs, tags and enables discovery by capability tags

`/src/AgentReputationRegistry.sol` - contract for storing ratings and calculating reputation scores for agents with rate limiting

`/test/AgentIdentityRegistry.t.sol` - tests for AgentIdentityRegistry contract

`/test/AgentReputationRegistry.t.sol` - tests for AgentReputationRegistry contract



## Build and Testing

- Install **foundry** if not installed already. You can follow the below steps:
```bash
curl -L https://foundry.paradigm.xyz | bash
source ~/.bashrc 
foundryup
```

- To install necessary libraries and build the contracts, run:
```bash
cd antiphon/contracts/rachax402
forge install foundry-rs/forge-std
forge build
```

- To test the contracts, run:
```bash
cd antiphon/contracts/rachax402

# for AgentIdentityRegistry contract
forge test --match-contract AgentIdentityRegistryTest -vvv

# for AgentReputationRegistry contract
forge test --match-contract AgentReputationRegistryTest -vvv

# for StorageReference Behavior contract Test
forge test --match-contract StorageReferenceDeleteBehaviorTest -vvv

# for fuzz testing
forge test --match-contract AgentReputationRegistryFuzzTest -vvv
forge test --match-contract AgentIdentityRegistryFuzzTest -vvv

# for invariant testing
forge test --match-contract AgentReputationRegistryInvariantTest -vvv
forge test --match-contract AgentIdentityRegistryInvariantTest -vvv
```

- To check the coverage report, run:
```bash
cd antiphon/contracts/rachax402
forge coverage
```


## Deploy Contract on Anvil(testing locally)

- To deploy the contracts on Anvil(locally), run:
```bash
cd antiphon/contracts/rachax402

# first terminal
anvil

# second terminal, deploy both contracts together(recommended)
forge script script/Deploy.s.sol:Deploy --broadcast --rpc-url http://localhost:854

# Deploy contracts separately
# Deploy Identity Registry
forge script script/DeployAgentIdentityRegistry.s.sol --rpc-url http://localhost:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 --broadcast

# Deploy Reputation Registry
forge script script/DeployAgentReputationRegistry.s.sol --rpc-url http://localhost:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 --broadcast
```

> Note: private key used here is test key provided by anvil, do not use in production environment


## Deploy Contract on Base Sepolia Testnet

- To deploy the contracts on Base Sepolia Testnet, run:
```bash
# deploy identity registry contract
forge script ./script/DeployAgentIdentityRegistry.s.sol --rpc-url $BASE_SEPOLIA_RPC_URL --private-key $PRIVATE_KEY --broadcast --verify --etherscan-api-key $ETHERSCAN_API_KEY -vvvv

# deploy reputation registry contract
forge script ./script/DeployAgentReputationRegistry.s.sol --rpc-url $BASE_SEPOLIA_RPC_URL --private-key $PRIVATE_KEY --broadcast --verify --etherscan-api-key $ETHERSCAN_API_KEY -vvvv
```

> Or, directly interact with the deployed contracts using the following addresses and ABIs on Etherscan


## Deploy Contract on Base Mainnet

**Prerequisites:** Copy `.env.example` to `.env` and set:
- `BASE_MAINNET_RPC_URL` – Alchemy/Infura Base mainnet RPC (e.g. `https://base-mainnet.g.alchemy.com/v2/YOUR_KEY`)
- `BASESCAN_API_KEY` – API key from [basescan.org](https://basescan.org/myapikey)
- `PRIVATE_KEY` – Deployer wallet private key (with enough ETH on Base for gas)

**Recommended flow (dry-run first, then deploy):**

```bash
cd antiphon/contracts/rachax402

# 1. Dry run (simulate without broadcasting)
forge script script/Deploy.s.sol:DeployAll --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY -vvvv

# 2. Deploy both contracts and verify on Basescan
forge script script/Deploy.s.sol:DeployAll --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY --broadcast --verify --chain-id 8453 --etherscan-api-key $BASESCAN_API_KEY -vvvv
```

**Deploy contracts separately:**

```bash
# AgentIdentityRegistry
forge script script/DeployAgentIdentityRegistry.s.sol:DeployAgentIdentityRegistry --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY --broadcast --verify --chain-id 8453 --etherscan-api-key $BASESCAN_API_KEY -vvvv

# AgentReputationRegistry
forge script script/DeployAgentReputationRegistry.s.sol:DeployAgentReputationRegistry --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY --broadcast --verify --chain-id 8453 --etherscan-api-key $BASESCAN_API_KEY -vvvv
```

**Alternative (using foundry.toml):** If `BASE_MAINNET_RPC_URL` and `BASESCAN_API_KEY` are set in `.env`, you can use:
```bash
forge script script/Deploy.s.sol:DeployAll --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY --broadcast --verify --chain base -vvvv
```

**Safety notes:**
- Always run a dry run first (omit `--broadcast`) to confirm gas and behavior
- Ensure the deployer wallet has sufficient ETH on Base mainnet for gas
- Both contracts have no constructor args; deployment is deterministic


## Deployed Contracts Address(Base Sepolia Testnet)

- Both Contracts are deployed on Base Sepolia Testnet and Verified successfully on Etherscan
```bash
ERC8004_IDENTITY_REGISTRY=0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb
ERC8004_REPUTATION_REGISTRY=0x3FdD300147940a35F32AdF6De36b3358DA682B5c
```

- Transaction Hashes for deployment:
```bash
IDENTITY_REGISTRY_DEPLOYMENT_TX_HASH=0x475ece37b46f9f5c7736b99d7730cd4aa95dfea234d0340e367db071a04368bf
REPUTATION_REGISTRY_DEPLOYMENT_TX_HASH=0x8d838194a700bb36723804d918df19359a8e540b583937ea4dba8f968ee499d5
```


## Get your alchemy API Keys

- Visit: `https://dashboard.alchemy.com/` and create a free account to get api keys and rpc urls for different testnets and mainnets.


----

# Getting Started

## File and Folder Structure

| File | Description |
|---|---|
| `/src/AgentIdentityRegistry.sol` | Agent registration, CID storage, capability-tag discovery |
| `/src/AgentReputationRegistry.sol` | Ratings, reputation scores, rate limiting |
| `/src/AgentTreasuryGuard.sol` | Enforced HBAR → token swap on SaucerSwap V1: per-tx and daily caps, owner approval above a threshold, on-chain slippage floor, pinned recipient, owner ≠ operator |
| `/test/AgentIdentityRegistry.t.sol` | Unit tests for Identity contract |
| `/test/AgentReputationRegistry.t.sol` | Unit tests for Reputation contract |
| `/test/unit/AgentTreasuryGuard.t.sol` | Unit & fuzz tests for AgentTreasuryGuard |
| `/script/Deploy.s.sol` | Deploys both contracts in order (recommended) |
| `/script/DeployHedera.s.sol` | Deploys Identity, Reputation, and AgentTreasuryGuard on Hedera Testnet (296) / Mainnet (295); `runGuardOnly()` redeploys just the Guard |
| `/script/DeployAgentIdentityRegistry.s.sol` | Standalone Identity deploy |
| `/script/DeployAgentReputationRegistry.s.sol` | Standalone Reputation deploy (reads `AGENT_IDENTITY_REGISTRY` from env) |

---

## Build and Testing

**Install Foundry** (skip if already installed):
```bash
curl -L https://foundry.paradigm.xyz | bash
source ~/.bashrc
foundryup
```

**Build:**
```bash
cd antiphon/contracts/rachax402
forge install foundry-rs/forge-std
forge build
```

**Run tests:**
```bash
cd antiphon/contracts/rachax402

# Unit tests
forge test --match-contract AgentIdentityRegistryTest -vvv
forge test --match-contract AgentReputationRegistryTest -vvv
forge test --match-contract StorageReferenceDeleteBehaviorTest -vvv

# Fuzz tests
forge test --match-contract AgentReputationRegistryFuzzTest -vvv
forge test --match-contract AgentIdentityRegistryFuzzTest -vvv

# Invariant tests
forge test --match-contract AgentReputationRegistryInvariantTest -vvv
forge test --match-contract AgentIdentityRegistryInvariantTest -vvv

# Coverage report
forge coverage
```

---

## Deploy Locally (Anvil)

```bash
cd antiphon/contracts/rachax402

# Terminal 1
anvil

# Terminal 2 — deploy both together (recommended)
forge script script/Deploy.s.sol:DeployAll --broadcast --rpc-url http://localhost:8545

# Or deploy separately (uses Anvil's default test key — never use in production)
forge script script/DeployAgentIdentityRegistry.s.sol \
  --rpc-url http://localhost:8545 \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --broadcast

# After Identity is deployed, set its address then deploy Reputation:
export AGENT_IDENTITY_REGISTRY=<identity_address_from_above>
forge script script/DeployAgentReputationRegistry.s.sol \
  --rpc-url http://localhost:8545 \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --broadcast
```

---

## Deploy on Base Sepolia (Testnet)

**Set env vars:**
```bash
export BASE_SEPOLIA_RPC_URL=https://base-sepolia.g.alchemy.com/v2/YOUR_KEY
export BASESCAN_API_KEY=your_basescan_api_key
export PRIVATE_KEY=your_deployer_private_key
```

**Deploy:**
```bash
cd antiphon/contracts/rachax402

# Deploy Identity
forge script script/DeployAgentIdentityRegistry.s.sol:DeployAgentIdentityRegistry \
  --rpc-url $BASE_SEPOLIA_RPC_URL \
  --private-key $PRIVATE_KEY \
  --broadcast --verify \
  --etherscan-api-key $BASESCAN_API_KEY -vvvv

# Deploy Reputation (pass Identity address)
export AGENT_IDENTITY_REGISTRY=<identity_address_from_above>
forge script script/DeployAgentReputationRegistry.s.sol:DeployAgentReputationRegistry \
  --rpc-url $BASE_SEPOLIA_RPC_URL \
  --private-key $PRIVATE_KEY \
  --broadcast --verify \
  --etherscan-api-key $BASESCAN_API_KEY -vvvv
```

**Already deployed on Base Sepolia (old versions — pre-audit fixes):**
```
ERC8004_IDENTITY_REGISTRY   = 0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb
ERC8004_REPUTATION_REGISTRY = 0x3FdD300147940a35F32AdF6De36b3358DA682B5c
```

---

## Deploy on Base Mainnet

### ETH Required

Base is an L2 — gas costs are very low.

| Item | Estimated Gas | Cost at 0.01 gwei | Cost at 0.1 gwei (spike) |
|---|---|---|---|
| AgentIdentityRegistry deploy | ~1,800,000 | ~$0.05 | ~$0.50 |
| AgentReputationRegistry deploy | ~1,500,000 | ~$0.04 | ~$0.40 |
| `transferOwnership` (×2) | ~30,000 | <$0.01 | <$0.05 |
| **Total** | **~3,330,000** | **~$0.10** | **~$1.00** |

**Recommendation: keep 0.005 ETH (~$10–15 at current prices) in the deployer wallet.** This gives a 10–15× buffer against gas spikes and leaves room for post-deploy ownership transfers.

> Get ETH on Base: bridge from Ethereum mainnet via [bridge.base.org](https://bridge.base.org), or buy directly on Coinbase and withdraw to Base.

---

### Prerequisites

Copy `.env.example` to `.env` and fill in:

```bash
BASE_MAINNET_RPC_URL=https://base-mainnet.g.alchemy.com/v2/YOUR_KEY   # Alchemy or Infura
BASESCAN_API_KEY=your_key_from_basescan.org                            # basescan.org/myapikey
PRIVATE_KEY=your_deployer_eoa_private_key                             # EOA with ETH on Base
MULTISIG_ADDRESS=your_gnosis_safe_address                              # 3-of-5 Safe for ownership
```

> **Never commit `.env` to git.** Add it to `.gitignore`.

---

### Mainnet Deploy — Step by Step

**Step 1 — Dry run (no broadcast, confirms gas + behavior):**
```bash
cd antiphon/contracts/rachax402

forge script script/Deploy.s.sol:DeployAll \
  --rpc-url $BASE_MAINNET_RPC_URL \
  --private-key $PRIVATE_KEY \
  -vvvv
```
Check the output: confirm both constructors simulate cleanly, no reverts, gas estimates look right.

**Step 2 — Deploy + verify on Basescan:**
```bash
forge script script/Deploy.s.sol:DeployAll \
  --rpc-url $BASE_MAINNET_RPC_URL \
  --private-key $PRIVATE_KEY \
  --broadcast --verify \
  --chain-id 8453 \
  --etherscan-api-key $BASESCAN_API_KEY \
  -vvvv
```
This deploys Identity first, then Reputation (passing Identity's address to its constructor), and auto-verifies both on Basescan.

**Step 3 — Transfer ownership to your multisig (do this immediately):**
```bash
# Using cast — transfers owner on both contracts from EOA to your Gnosis Safe
cast send <IDENTITY_ADDRESS> "transferOwnership(address)" $MULTISIG_ADDRESS \
  --rpc-url $BASE_MAINNET_RPC_URL \
  --private-key $PRIVATE_KEY

cast send <REPUTATION_ADDRESS> "transferOwnership(address)" $MULTISIG_ADDRESS \
  --rpc-url $BASE_MAINNET_RPC_URL \
  --private-key $PRIVATE_KEY
```

**Step 4 — Confirm on Basescan:**
```bash
# Verify owner is now the multisig (should return MULTISIG_ADDRESS)
cast call <IDENTITY_ADDRESS>   "owner()" --rpc-url $BASE_MAINNET_RPC_URL
cast call <REPUTATION_ADDRESS> "owner()" --rpc-url $BASE_MAINNET_RPC_URL

# Verify Reputation points at the correct Identity
cast call <REPUTATION_ADDRESS> "identityRegistry()" --rpc-url $BASE_MAINNET_RPC_URL
```

**Step 5 — (Optional) Separate deploys if Deploy.s.sol isn't set up:**
```bash
# Identity
forge script script/DeployAgentIdentityRegistry.s.sol:DeployAgentIdentityRegistry \
  --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY \
  --broadcast --verify --chain-id 8453 --etherscan-api-key $BASESCAN_API_KEY -vvvv

# Reputation (set Identity address first)
export AGENT_IDENTITY_REGISTRY=<identity_address>
forge script script/DeployAgentReputationRegistry.s.sol:DeployAgentReputationRegistry \
  --rpc-url $BASE_MAINNET_RPC_URL --private-key $PRIVATE_KEY \
  --broadcast --verify --chain-id 8453 --etherscan-api-key $BASESCAN_API_KEY -vvvv
```

---

### Post-Deploy Checklist

```
[ ] Both contracts verified and source visible on basescan.org
[ ] owner() returns your Gnosis Safe address on both contracts
[ ] identityRegistry() on Reputation returns the correct Identity address
[ ] paused() returns false on both contracts
[ ] Set up Tenderly alerts on: pause(), adminRemoveAgent(), removeRating(), transferOwnership()
[ ] Monitor for unusual registration volume for first 7 days
[ ] Update this README with mainnet addresses and tx hashes (see format below)
```

---

## Deployed Contracts

### Base Sepolia Testnet (pre-audit — old versions)
```
ERC8004_IDENTITY_REGISTRY              = 0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb
ERC8004_REPUTATION_REGISTRY            = 0x3FdD300147940a35F32AdF6De36b3358DA682B5c
IDENTITY_REGISTRY_DEPLOYMENT_TX_HASH  = 0x475ece37b46f9f5c7736b99d7730cd4aa95dfea234d0340e367db071a04368bf
REPUTATION_REGISTRY_DEPLOYMENT_TX_HASH= 0x8d838194a700bb36723804d918df19359a8e540b583937ea4dba8f968ee499d5
```

### Base Mainnet
```
ERC8004_IDENTITY_REGISTRY            = 0x2Ad463E1f6783e610504A1027D6AdE8b2DcF10b2
ERC8004_REPUTATION_REGISTRY          = 0x96EE446A832b7AdcF598C4B2340131f622677c25
IDENTITY_REGISTRY_DEPLOYMENT_TX      = https://basescan.org/address/0x2Ad463E1f6783e610504A1027D6AdE8b2DcF10b2
REPUTATION_REGISTRY_DEPLOYMENT_TX    = https://basescan.org/address/0x96EE446A832b7AdcF598C4B2340131f622677c25
```

---

## Hedera Deployment (`AgentIdentityRegistry`, `AgentReputationRegistry`, `AgentTreasuryGuard`)

The app header **Hedera Testnet** reads these registries and the HCS audit topic. Hedera Mainnet is not deployed.

**`AgentTreasuryGuard`: one typed swap, enforced on-chain.** The operator (the agent's hot key) can only call `swapExactHbarForTokens`: HBAR in, an allowlisted token out, through an allowlisted SaucerSwap V1 router. The Guard encodes the router call itself and never forwards caller calldata.

- **Caps:** a per-transaction cap, a rolling UTC-day limit and an approval threshold. The owner lifts only the threshold, with `approveSwap` (single-use, bound to operator + router + path + amount, expires within 1 day); the other two caps always bind.
- **Slippage:** `amountOutMin` must reach `quote × (1 − maxSlippageBps)`, with the quote read from the router in the same transaction. It is not an oracle: an already-manipulated pool passes, and the caps bound that loss. The delivered amount is measured, and the swap reverts below `amountOutMin`.
- **Recipient:** tokens go to an owner-set address (default: the deployer), never the operator. The Guard never holds tokens.
- **Roles never overlap:** the owner administers and cannot trade; the operator trades and cannot administer. The Guard refuses an owner equal to the operator.
- **Allowlists:** routers and tokens are separate lists, so a token can never be called as a router. The script picks the ids by chain id: testnet router `0.0.19264`, WHBAR `0.0.15058`, USDC `0.0.5449`; mainnet router `0.0.3045981`, WHBAR `0.0.1456986`, USDC `0.0.456858`.
- **Views:** `previewSwap(...)` returns the exact decision and its reason without sending anything. `evaluateAndRecordAction` only records a verdict (ledger or dry run); never call it before a swap, it would count the amount twice.
- **Limits:** HBAR → token only, SaucerSwap V1 only. The recipient must be able to receive the output HTS token: accounts from `npm run hedera:accounts` and auto-created accounts auto-associate, any other account must associate first or the swap reverts (nothing is lost). A real swap has not been run yet; make the first one 1 HBAR.

**Status: deployed on Hedera Testnet (chain 296), 2026-12-03.** Announced as `GENESIS` (sequence 5) on the audit topic [`0.0.11713126`](https://hashscan.io/testnet/topic/0.0.11713126).

| Contract | Address |
|---|---|
| `AgentIdentityRegistry` | [`0x22D8D8b41977832e985878c641439b858F1A12a6`](https://hashscan.io/testnet/contract/0x22D8D8b41977832e985878c641439b858F1A12a6) |
| `AgentReputationRegistry` | [`0x4375620Ca653c777F4A349Dd10EFB2e81Edbc134`](https://hashscan.io/testnet/contract/0x4375620Ca653c777F4A349Dd10EFB2e81Edbc134) |
| `AgentTreasuryGuard` | [`0xAA0f34b4F2613d89CAd077E7dc848d45e2018f04`](https://hashscan.io/testnet/contract/0xAA0f34b4F2613d89CAd077E7dc848d45e2018f04) |

- **Roles:** the owner of all three is the Guard admin `0.0.11717226`. The Guard's operator is AgentA `0.0.11713092`, and swapped tokens go to the owner.
- **Read back on-chain:** caps 10 / 50 / 5 HBAR, 2% slippage, the router and both tokens allowlisted, the Guard funded with 20 HBAR. `previewSwap` against the live router approves a 1 HBAR swap at the 2% floor and refuses the cases it should. No swap has been sent yet.
- **Cost:** about 21 HBAR to deploy all three (about 7 each, plus about 0.6 for the config calls).

The first testnet deployment is retired. Do not use it:

- Its owner and operator key was published in git history, so anyone could administer it.
- It was configured in weibars (1 HBAR = 1e18), but the Hedera EVM counts tinybars (1 HBAR = 1e8). Registration and rating could never be paid, and the guard caps never bound.
- Retired addresses, for reference only: identity `0x469e…826d`, reputation `0xdaB6…5025`, guard `0xd539…D0c6`.

**Units.** On Hedera, `msg.value` and balances inside contracts are tinybars. The contracts keep their `*Wei` names; read them as tinybars. Only the JSON-RPC relay (Hashio) speaks weibars. `DeployHedera.s.sol` takes `*_TINYBARS` env values (defaults: fee 0.01 HBAR, stake 0.05 HBAR, guard 10 / 50 / 5 HBAR per tx / day / approval) and rejects weibar-scale values.

**Deploy on Hedera Testnet (Chain ID 296) / Mainnet (Chain ID 295).**

1. **Owner key:** `npm run hedera:accounts -- --roles guardAdmin` in `antiphon/server`, then copy its `GUARD_ADMIN_ACCOUNT_ID` and `GUARD_ADMIN_PRIVATE_KEY` lines into `contracts/rachax402/.env` unchanged, and delete any old `HEDERA_PRIVATE_KEY` line there (it was AgentA's). The deployer owns all three contracts and must not be AgentA's key.
2. **Operator:** set `AGENT_OPERATOR_ADDRESS` to AgentA's EVM address (required; the script refuses an empty value or the deployer). Optional: `GUARD_SWAP_RECIPIENT`, and `GUARD_OWNER_ADDRESS` (for example a Safe; two-step, it must call `acceptOwnership`).
3. **Test, rehearse, deploy.** Observed on testnet: about 21 HBAR for all three contracts (about 7 each, plus about 0.6 for the config calls). Add `--sig "runGuardOnly()"` to either `forge script` line to redeploy only the Guard and keep the registries. Load the env and test:
```bash
cd antiphon/contracts/rachax402 && forge test --offline && set -a && source .env && set +a
```
Rehearse (no `--broadcast`, sends nothing):
```bash
forge script script/DeployHedera.s.sol:DeployHedera --rpc-url $HEDERA_TESTNET_RPC_URL --private-key $GUARD_ADMIN_PRIVATE_KEY --legacy -vvv
```
Deploy for real:
```bash
forge script script/DeployHedera.s.sol:DeployHedera --rpc-url $HEDERA_TESTNET_RPC_URL --private-key $GUARD_ADMIN_PRIVATE_KEY --broadcast --legacy --slow -vvv
```
4. **Fund the Guard** (it holds nothing after deploy). The relay divides values by 1e10, so `20ether` is 20 HBAR (the contract sees 20 × 1e8 tinybars). Do not send value from a `forge script`:
```bash
cast send <GUARD_ADDRESS> --value 20ether --rpc-url $HEDERA_TESTNET_RPC_URL --private-key $GUARD_ADMIN_PRIVATE_KEY --legacy
```
5. **After deploying:** copy the three addresses into the `.env` files, then run `npm run hedera:topic -- --announce` in `antiphon/server`.

---

## Get API Keys

- **Alchemy RPC:** [dashboard.alchemy.com](https://dashboard.alchemy.com) — free tier covers mainnet
- **Basescan API:** [basescan.org/myapikey](https://basescan.org/myapikey) — needed for contract verification
- **Gnosis Safe (multisig):** [app.safe.global](https://app.safe.global) — create a 3-of-5 Safe on Base before deploying