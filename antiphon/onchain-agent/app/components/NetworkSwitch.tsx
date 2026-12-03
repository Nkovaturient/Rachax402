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
    <label className="flex items-center gap-1.5 shrink-0">
      <span className="sr-only">Network</span>
      <select
        aria-label="Network"
        value={network}
        onChange={(event) => {
          const next = event.target.value as DemoNetworkId;
          if (!isDemoNetworkSelectable(next)) return;
          writeNetworkCookie(next);
          setNetwork(next);
        }}
        className="text-xs rounded-full border border-white/15 bg-black/30 text-primary px-2.5 py-1.5 max-w-[10.5rem] outline-none"
      >
        {DEMO_NETWORK_IDS.map((id) => {
          const disabled = !isDemoNetworkSelectable(id);
          return (
            <option key={id} value={id} disabled={disabled}>
              {networkLabel(id)}
              {disabled ? " (not configured)" : ""}
            </option>
          );
        })}
      </select>
    </label>
  );
}
