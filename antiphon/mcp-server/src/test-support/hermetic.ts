/**
 * Import this first in every test file. It makes a test run unable to spend or leak anything:
 *   - clears every credential and setting the payer reads, so a shell that exports real keys cannot reach a test;
 *   - blocks every socket that is not loopback, so nothing can reach Base, Hedera, Pinata or a facilitator.
 * Tests build their own throwaway keys and talk only to the local mock service.
 */

import net from "node:net";

for (const name of [
  "RACHAX402_PRIVATE_KEY",
  "X402_NETWORK",
  "X402_PREFERRED_RAIL",
  "BASE_RPC_URL",
  "HEDERA_ACCOUNT_ID",
  "HEDERA_PRIVATE_KEY",
  "HEDERA_NETWORK",
  "HEDERA_X402_ALLOWED_PAYEES",
  "HEDERA_X402_MAX_HBAR",
  "HEDERA_X402_TURN_BUDGET_HBAR",
  "AGENT_B_HEDERA_ACCOUNT_ID",
  "PINATA_HEDERA_ACCOUNT_ID",
  "PINATA_JWT",
  "PINATA_GATEWAY",
]) {
  delete process.env[name];
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);

/** Every connection attempt to a non-loopback host, so a test can assert there were none. */
export const blockedConnections: string[] = [];

const realConnect = net.Socket.prototype.connect;

function targetHost(args: unknown[]): string | null {
  // net.connect() hands Socket#connect a pre-normalised `[options, callback]` array, not the options itself.
  const [first, second] = Array.isArray(args[0]) ? [(args[0] as unknown[])[0], undefined] : args;
  if (typeof first === "object" && first !== null) {
    const options = first as { host?: string; path?: string };
    return options.path ? null : (options.host ?? "localhost");
  }
  if (typeof first === "number") return typeof second === "string" ? second : "localhost";
  return null; // a unix socket path
}

net.Socket.prototype.connect = function guardedConnect(this: net.Socket, ...args: unknown[]) {
  const host = targetHost(args);
  if (host !== null && !LOOPBACK.has(host)) {
    blockedConnections.push(host);
    // Fail the socket the way an unreachable host would, instead of throwing: undici connects from a microtask,
    // where a throw is an uncaught exception that takes the whole test process down.
    process.nextTick(() => this.destroy(new Error(`hermetic test: blocked connection to ${host}`)));
    return this;
  }
  return (realConnect as (...a: unknown[]) => net.Socket).apply(this, args);
} as typeof net.Socket.prototype.connect;
