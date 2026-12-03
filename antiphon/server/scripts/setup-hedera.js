#!/usr/bin/env node
/**
 * Creates the Antiphon HCS audit topic on Hedera TESTNET, and optionally announces a deployment on it.
 *
 */
import { Client, PublicKey } from "@hiero-ledger/sdk";
import {
  CliError,
  HASHSCAN,
  RETIRED_PUBLIC_KEYS,
  accountIdFromEnv,
  contractFromEnv,
  fetchAccount,
  fetchTopic,
  loadEnv,
  parseArgs,
  privateKeyFromEnv,
  requireTestnet,
  runCli,
  sleep,
  topicIdFromEnv,
} from "./lib/hedera-common.js";
import { buildMessage, buildSubmitTx, buildTopicCreateTx } from "./lib/hedera-builders.js";

const USAGE = `
Usage (run from antiphon/server):
  npm run hedera:topic -- [options]

Creates the audit topic if HEDERA_HCS_TOPIC_ID is empty. Needs, in antiphon/server/.env:
  HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY          new AgentA: pays fees, becomes topic admin
  AGENT_B_HEDERA_ACCOUNT_ID, PINATA_HEDERA_ACCOUNT_ID   their public keys are read from the Mirror Node

Options:
  --announce   Post a GENESIS message listing the deployed contracts (reads HEDERA_TESTNET_* from .env).
               Run it after deploying the contracts, on the topic already in HEDERA_HCS_TOPIC_ID.
  --dry-run    Rehearse: build the transactions offline and print them. Submits nothing.
  --help       Show this text.

Note: pass options after "--" so npm does not swallow them, e.g. npm run hedera:topic -- --announce
`;

async function writerKey(accountId, label) {
  const info = await fetchAccount(accountId);
  if (!info) {
    throw new CliError(`${label} ${accountId} was not found on the testnet Mirror Node. Check the id, or retry in a few seconds.`);
  }
  if (info.key?._type !== "ECDSA_SECP256K1") {
    throw new CliError(`${label} ${accountId} does not use a single ECDSA key (found ${info.key?._type ?? "none"}).`);
  }
  const retired = RETIRED_PUBLIC_KEYS.get(info.key.key.toLowerCase());
  if (retired) throw new CliError(`${label} ${accountId} uses the ${retired}. Create a fresh account with \`npm run hedera:accounts\`.`);
  return { publicKey: PublicKey.fromStringECDSA(info.key.key), evm: info.evm_address };
}

async function main() {
  loadEnv();
  const args = parseArgs(process.argv.slice(2), { flags: ["announce", "dry-run", "help"] });
  if (args.help) return void console.log(USAGE);
  requireTestnet();

  const dryRun = Boolean(args["dry-run"]);
  const operatorId = accountIdFromEnv("HEDERA_ACCOUNT_ID");
  const operatorKey = privateKeyFromEnv("HEDERA_PRIVATE_KEY");
  const agentBId = accountIdFromEnv("AGENT_B_HEDERA_ACCOUNT_ID");
  const pinataId = accountIdFromEnv("PINATA_HEDERA_ACCOUNT_ID");
  if (new Set([operatorId, agentBId, pinataId]).size !== 3) {
    throw new CliError("HEDERA_ACCOUNT_ID, AGENT_B_HEDERA_ACCOUNT_ID and PINATA_HEDERA_ACCOUNT_ID must be three different accounts.");
  }
  const existingTopic = topicIdFromEnv("HEDERA_HCS_TOPIC_ID");

  if (existingTopic && !args.announce) {
    console.log(`HEDERA_HCS_TOPIC_ID is already set (${existingTopic}); nothing to create.`);
    console.log(`  ${HASHSCAN}/topic/${existingTopic}`);
    console.log("After the contracts are deployed, run: npm run hedera:topic -- --announce");
    return;
  }
  if (args.announce && !existingTopic) {
    throw new CliError("--announce posts to an existing topic. Create it first (run without --announce), then set HEDERA_HCS_TOPIC_ID.");
  }

  const operatorPublicKey = operatorKey.publicKey;
  const operatorEvm = `0x${operatorPublicKey.toEvmAddress()}`;

  const operatorInfo = await fetchAccount(operatorId);
  if (operatorInfo?.key?._type === "ECDSA_SECP256K1" && operatorInfo.key.key.toLowerCase() !== operatorPublicKey.toStringRaw().toLowerCase()) {
    throw new CliError(`HEDERA_PRIVATE_KEY does not control ${operatorId} (the public keys differ). Fix .env first.`);
  }
  const agentB = await writerKey(agentBId, "AGENT_B_HEDERA_ACCOUNT_ID");
  const pinata = await writerKey(pinataId, "PINATA_HEDERA_ACCOUNT_ID");

  const client = Client.forTestnet().setOperator(operatorId, operatorKey);
  try {
    if (args.announce) {
      const contracts = {
        identity: contractFromEnv("HEDERA_TESTNET_IDENTITY_REGISTRY"),
        reputation: contractFromEnv("HEDERA_TESTNET_REPUTATION_REGISTRY"),
        guard: contractFromEnv("HEDERA_TESTNET_TREASURY_GUARD"),
      };
      const json = buildMessage("GENESIS", {
        chainId: 296,
        topic: existingTopic,
        operator: { account: operatorId, evm: operatorEvm },
        agentB: { account: agentBId, evm: agentB.evm },
        pinata: { account: pinataId, evm: pinata.evm },
        contracts,
      });
      if (dryRun) {
        console.log(`DRY RUN. Would post this GENESIS message (${Buffer.byteLength(json)} bytes) to ${existingTopic}:\n${json}`);
        return;
      }
      const tx = buildSubmitTx(existingTopic, json);
      const response = await tx.execute(client);
      const receipt = await response.getReceipt(client);
      console.log(`✔ GENESIS posted to ${existingTopic}, sequence ${receipt.topicSequenceNumber}.`);
      console.log(`  ${HASHSCAN}/topic/${existingTopic}`);
      return;
    }

    const createTx = buildTopicCreateTx({
      operatorId,
      operatorPublicKey,
      writerPublicKeys: [agentB.publicKey, pinata.publicKey],
    });

    if (dryRun) {
      const frozen = createTx.freezeWith(client);
      console.log("DRY RUN: nothing is submitted.");
      console.log(`  admin key   : ${operatorId} (operator)`);
      console.log(`  submit key  : any 1 of [${operatorId}, ${agentBId}, ${pinataId}]`);
      console.log(`  auto-renew  : ${operatorId}`);
      console.log(`  transaction : builds, ${frozen.toBytes().length} bytes`);
      return;
    }

    console.log(`Creating the audit topic (admin ${operatorId}; writers ${operatorId}, ${agentBId}, ${pinataId})...`);
    const created = await createTx.execute(client);
    const topicId = (await created.getReceipt(client)).topicId.toString();
    console.log(`✔ topic created: ${topicId}`);
    console.log(`  ${HASHSCAN}/topic/${topicId}`);

    // Canary: proves the operator can write. No contract addresses, so it is valid before any deploy.
    const init = buildMessage("TOPIC_INIT", {
      topic: topicId,
      admin: operatorId,
      writers: [operatorId, agentBId, pinataId],
    });
    const initReceipt = await (await buildSubmitTx(topicId, init).execute(client)).getReceipt(client);
    console.log(`✔ TOPIC_INIT posted, sequence ${initReceipt.topicSequenceNumber}.`);

    for (let attempt = 0; attempt < 8; attempt++) {
      const info = await fetchTopic(topicId).catch(() => null);
      if (info) {
        console.log(`✔ Mirror Node sees the topic. admin key set: ${info.admin_key ? "yes" : "NO (unexpected)"}, submit key set: ${info.submit_key ? "yes" : "NO (unexpected)"}.`);
        break;
      }
      await sleep(2_000);
    }

    console.log(`
Put the topic id in .env (antiphon/server, antiphon/onchain-agent) and in the Vercel projects:
  HEDERA_HCS_TOPIC_ID=${topicId}
antiphon/onchain-agent/.env also needs:
  HEDERA_LEDGER_TOPIC_ID=${topicId}
`);
  } finally {
    client.close();
  }
}

runCli(main);
