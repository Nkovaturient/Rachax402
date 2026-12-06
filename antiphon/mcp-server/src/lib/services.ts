/** The live services this package talks to by default, in one place (same hosts as server/services.manifest.json). */

export const ANALYZER_SERVICE_URL = "https://rachax402-analyzer.vercel.app";

/** IPFS storage (Pinata). Only the Railway hostname predates the move to Pinata; the service behind it is current. */
export const STORAGE_SERVICE_URL = "https://rachax402-services.vercel.app";

/** AgentA's own production host — the x402-gated hire endpoint and its free P&L readout. */
export const AGENTA_SERVICE_URL = "https://antiphon-sdg.vercel.app";
