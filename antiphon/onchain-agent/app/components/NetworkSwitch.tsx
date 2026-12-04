"use client";

import { useEffect, useState } from "react";
import {
  DEMO_NETWORK_IDS,
  NETWORK_CHANGE_EVENT,
  type DemoNetworkId,
  isDemoNetworkSelectable,
  networkLabel,
  readNetworkCookieFromDocument,
  writeNetworkCookie,
} from "@/lib/network/selection";

const NETWORK_DOT: Record<DemoNetworkId, string> = {
  "base-mainnet": "#7aa2ff",
  "base-sepolia": "#9db9ff",
  "hedera-testnet": "#b39dfa",
  "hedera-mainnet": "#b39dfa",
};

export function NetworkSwitch() {
  const [network, setNetwork] = useState<DemoNetworkId>("base-sepolia");

  useEffect(() => {
    let cancelled = false;

    const apply = (id: DemoNetworkId) => {
      if (!cancelled && isDemoNetworkSelectable(id)) setNetwork(id);
    };

    const fromCookie = readNetworkCookieFromDocument();
    if (fromCookie) apply(fromCookie);

    fetch("/api/network", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { network?: string } | null) => {
        const parsed = body?.network;
        if (
          parsed === "base-sepolia" ||
          parsed === "base-mainnet" ||
          parsed === "hedera-testnet" ||
          parsed === "hedera-mainnet"
        ) {
          apply(parsed);
        }
      })
      .catch(() => undefined);

    const onChange = (event: Event) => {
      const id = (event as CustomEvent<DemoNetworkId>).detail;
      if (id) apply(id);
    };
    window.addEventListener(NETWORK_CHANGE_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(NETWORK_CHANGE_EVENT, onChange);
    };
  }, []);

  return (
    <label className="inline-flex h-8 items-center gap-2 rounded-full border border-white/12 bg-white/[0.03] pl-2.5 pr-1 transition-colors hover:border-white/20">
      <span className="sr-only">Network</span>
      <span
        aria-hidden
        className="h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: NETWORK_DOT[network] }}
      />
      <select
        aria-label="Network"
        value={network}
        onChange={(event) => {
          const next = event.target.value as DemoNetworkId;
          if (!isDemoNetworkSelectable(next)) return;
          writeNetworkCookie(next);
          setNetwork(next);
        }}
        className="select h-full max-w-[9.5rem] cursor-pointer self-stretch border-0 bg-transparent py-0 pr-6 font-mono text-[11px] leading-none tracking-[0.02em] text-secondary outline-none focus:text-primary"
      >
        {DEMO_NETWORK_IDS.map((id) => {
          const disabled = !isDemoNetworkSelectable(id);
          return (
            <option key={id} value={id} disabled={disabled} className="bg-[#121110] text-[#f6f1e6]">
              {networkLabel(id)}
              {disabled ? " (not configured)" : ""}
            </option>
          );
        })}
      </select>
    </label>
  );
}
