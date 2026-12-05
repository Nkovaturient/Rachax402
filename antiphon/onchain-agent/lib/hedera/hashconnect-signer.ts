/**
 * Browser-side Hedera signer for the Hire Agent page: a HashPack-backed implementation of
 * x402's `ClientHederaSigner` interface, mirroring the exact TransferTransaction shape
 * `@x402/hedera`'s own `createClientHederaSigner` builds server-side — just signed by the
 * wallet via HashConnect instead of a private key we hold.
 */
"use client";

import { HashConnect } from "hashconnect";
import {
  AccountId,
  Hbar,
  LedgerId,
  TransactionId,
  TransferTransaction,
} from "@hashgraph/sdk";

export interface PaymentRequirementsLike {
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  extra?: Record<string, unknown>;
}

export interface ClientHederaSigner {
  readonly accountId: string;
  createPartiallySignedTransferTransaction(requirements: PaymentRequirementsLike): Promise<string>;
}

const DAPP_METADATA = {
  name: "Antiphon — Hire AgentA",
  description: "Pay AgentA's x402 hire endpoint on Hedera Testnet.",
  icons: ["https://antiphon-sdg.vercel.app/logo.png"],
  url: "https://antiphon-sdg.vercel.app",
};

let hashConnectInstance: HashConnect | null = null;
let initPromise: Promise<HashConnect> | null = null;

/** Lazily creates and initializes the one HashConnect instance this page needs. */
export function getHashConnect(): Promise<HashConnect> {
  if (initPromise) return initPromise;

  const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
  if (!projectId) {
    throw new Error(
      "NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID is not set. Get a free id at https://cloud.reown.com.",
    );
  }

  initPromise = (async () => {
    const hashconnect = new HashConnect(LedgerId.TESTNET, projectId, DAPP_METADATA, true);
    await hashconnect.init();
    hashConnectInstance = hashconnect;
    return hashconnect;
  })();
  return initPromise;
}

/** Opens the HashPack pairing modal and resolves with the first connected account id. */
export async function connectWallet(): Promise<string> {
  const hashconnect = await getHashConnect();
  if (hashconnect.connectedAccountIds.length > 0) {
    return hashconnect.connectedAccountIds[0].toString();
  }
  const pairingPromise = hashconnect.pairingEvent.once();
  await hashconnect.openPairingModal();
  const pairing = await pairingPromise;
  const accountId = pairing.accountIds?.[0];
  if (!accountId) throw new Error("HashPack did not return an account id");
  return accountId;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/**
 * WalletConnect/HashPack rejections are commonly plain `{ code, message }` objects, not
 * `Error` instances — `@x402/fetch`'s own catch only reads `.message` off real Errors, so an
 * unwrapped rejection surfaces as "Unknown error". Always log the raw value and normalize it.
 */
function describeThrown(err: unknown): string {
  console.error("[hire] signer error (raw):", err);
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const obj = err as Record<string, unknown>;
    const code = obj.code;
    const msg = obj.message ?? obj.reason ?? obj.error;
    if (code === 4001 || code === 5000 || /reject/i.test(String(msg ?? ""))) {
      return "You declined the request in HashPack.";
    }
    if (typeof msg === "string") return msg;
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return String(err);
}

/** Wraps a connected HashPack account as an x402 `ClientHederaSigner`. */
export function createHashConnectSigner(
  accountId: string,
  hashconnect: HashConnect,
): ClientHederaSigner {
  return {
    accountId,
    async createPartiallySignedTransferTransaction(requirements) {
      const feePayer = requirements.extra?.feePayer;
      if (typeof feePayer !== "string") {
        throw new Error("feePayer is required in paymentRequirements.extra");
      }
      const amount = BigInt(requirements.amount);
      if (amount <= 0n) throw new Error("amount must be greater than zero");

      const payer = AccountId.fromString(accountId);
      const payTo = AccountId.fromString(requirements.payTo);

      // WalletConnect's hedera_signTransaction wire format carries one node-specific
      // TransactionBody, so the node id must be set explicitly — freezeWith(client) instead
      // leaves every node in the client's network as a candidate, which HashPack rejects with
      // "transaction did not have exactly one node ID set".
      const tx = new TransferTransaction()
        .addHbarTransfer(payer, Hbar.fromTinybars((-amount).toString()))
        .addHbarTransfer(payTo, Hbar.fromTinybars(amount.toString()))
        .setTransactionId(TransactionId.generate(AccountId.fromString(feePayer)))
        .setNodeAccountIds([new AccountId(3)]);

      try {
        tx.freeze();
        const signed = await hashconnect.signTransaction(payer, tx);
        return toBase64(signed.toBytes());
      } catch (err) {
        throw new Error(describeThrown(err));
      }
    },
  };
}
