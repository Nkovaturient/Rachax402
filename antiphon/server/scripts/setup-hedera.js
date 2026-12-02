import {
  Client,
  PrivateKey,
  AccountCreateTransaction,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
  Hbar,
} from "@hiero-ledger/sdk";
import dotenv from "dotenv";

dotenv.config();

async function main() {
  const operatorId = process.env.HEDERA_ACCOUNT_ID || "0.0.4528625";
  const rawPrivKey =
    process.env.HEDERA_PRIVATE_KEY ||
    "0xd43aa8eaeafc0defb27a8eadf09669bf0e3368d3ea28fc9c5c29c8ec543c0710";

  const cleanHex = rawPrivKey.startsWith("0x") ? rawPrivKey.slice(2) : rawPrivKey;
  const operatorKey = PrivateKey.fromStringECDSA(cleanHex);
  const client = Client.forTestnet().setOperator(operatorId, operatorKey);

  console.log("Operator Account ID:", operatorId);
  console.log("Operator EVM Address:", `0x${operatorKey.publicKey.toEvmAddress()}`);

  // 1. Check or create AgentB ECDSA account with 50 HBAR initial balance
  let agentBAccountId = process.env.AGENT_B_HEDERA_ACCOUNT_ID;
  let agentBPrivateKeyHex = process.env.AGENT_B_PRIVATE_KEY;
  let agentBEvmAddress = process.env.AGENT_B_EVM_ADDRESS;

  if (!agentBAccountId || !agentBPrivateKeyHex) {
    console.log("Creating new ECDSA Hedera Testnet account for AgentB with 50 HBAR...");
    const agentBKey = PrivateKey.generateECDSA();
    const agentBPubKey = agentBKey.publicKey;
    agentBPrivateKeyHex = `0x${agentBKey.toStringRaw()}`;
    agentBEvmAddress = `0x${agentBPubKey.toEvmAddress()}`;

    const createTx = await new AccountCreateTransaction()
      .setECDSAKeyWithAlias(agentBKey)
      .setInitialBalance(new Hbar(50))
      .execute(client);

    const createReceipt = await createTx.getReceipt(client);
    agentBAccountId = createReceipt.accountId.toString();
    console.log("Created AgentB Account ID:", agentBAccountId);
    console.log("AgentB EVM Address:", agentBEvmAddress);
    console.log("AgentB Private Key:", agentBPrivateKeyHex);
  } else {
    console.log("Using existing AgentB Account ID:", agentBAccountId);
  }

  // 2. Check or create HCS Audit Topic
  let topicId = process.env.HEDERA_HCS_TOPIC_ID;
  if (!topicId) {
    console.log("Creating Hedera Consensus Service (HCS) Audit Topic...");
    const topicTx = await new TopicCreateTransaction()
      .setTopicMemo("Antiphon x402 & DeFi Immutable Audit Ledger")
      .setSubmitKey(operatorKey.publicKey)
      .execute(client);

    const topicReceipt = await topicTx.getReceipt(client);
    topicId = topicReceipt.topicId.toString();
    console.log("Created HCS Topic ID:", topicId);
  } else {
    console.log("Using existing HCS Topic ID:", topicId);
  }

  // 3. Submit genesis audit message
  const genesisPayload = {
    version: "1.0",
    type: "GENESIS",
    timestamp: new Date().toISOString(),
    network: "hedera:testnet",
    chainId: 296,
    operatorAccountId: operatorId,
    operatorEvmAddress: `0x${operatorKey.publicKey.toEvmAddress()}`,
    agentBAccountId,
    agentBEvmAddress,
    contracts: {
      identityRegistry: "0x469e747e4bEe661989DC7b1C988E0fBC87d5826d",
      reputationRegistry: "0xdaB66B53c1041Ac60cD238beAe885f8741415025",
      treasuryGuard: "0xd5392b8E9713a48eF8029AD44b1ffFc6B903D0c6",
    },
    initialGuardVerifications: {
      allowedTxHash: "0x12dbe3cfb12114e55316279319e4ad8c9c0ad60e68055efe04bc64593d177feb",
      blockedTxHash: "0x3ba14561c278795b5e5e0b1c63e29a861a6225d8bfdf59c0ce0eddba5ad55e20",
    },
  };

  const submitTx = await new TopicMessageSubmitTransaction()
    .setTopicId(topicId)
    .setMessage(JSON.stringify(genesisPayload))
    .execute(client);

  const submitReceipt = await submitTx.getReceipt(client);
  console.log(
    "Submitted Genesis Audit Message! Sequence Number:",
    submitReceipt.topicSequenceNumber.toString(),
    "TxId:",
    submitTx.transactionId.toString()
  );

  console.log("\n=== SUMMARY JSON ===");
  console.log(
    JSON.stringify(
      {
        HEDERA_NETWORK: "testnet",
        HEDERA_ACCOUNT_ID: operatorId,
        HEDERA_PRIVATE_KEY: `0x${cleanHex}`,
        HEDERA_HCS_TOPIC_ID: topicId,
        AGENT_B_HEDERA_ACCOUNT_ID: agentBAccountId,
        AGENT_B_PRIVATE_KEY: agentBPrivateKeyHex,
        AGENT_B_EVM_ADDRESS: agentBEvmAddress,
        HEDERA_TESTNET_IDENTITY_REGISTRY: "0x469e747e4bEe661989DC7b1C988E0fBC87d5826d",
        HEDERA_TESTNET_REPUTATION_REGISTRY: "0xdaB66B53c1041Ac60cD238beAe885f8741415025",
        HEDERA_TESTNET_TREASURY_GUARD: "0xd5392b8E9713a48eF8029AD44b1ffFc6B903D0c6",
      },
      null,
      2
    )
  );

  client.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
