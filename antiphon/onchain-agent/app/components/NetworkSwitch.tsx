"use client";

import { useEffect, useState } from "react";
import { Select } from "@/app/components/ui/Select";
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
    <Select
      label="Network"
      size="sm"
      value={network}
      onChange={(next) => {
        const id = next as DemoNetworkId;
        if (!isDemoNetworkSelectable(id)) return;
        writeNetworkCookie(id);
        setNetwork(id);
      }}
      options={DEMO_NETWORK_IDS.map((id) => {
        const selectable = isDemoNetworkSelectable(id);
        return {
          value: id,
          label: networkLabel(id),
          dot: NETWORK_DOT[id],
          disabled: !selectable,
          hint: selectable ? undefined : "not configured",
        };
      })}
      className="w-[9.75rem]"
    />
  );
}
