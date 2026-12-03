import { NextResponse } from "next/server";
import { resolveRequestNetworkId } from "@/lib/network/active-network";
import {
  DEMO_NETWORK_IDS,
  isDemoNetworkSelectable,
  networkLabel,
} from "@/lib/network/selection";

export async function GET() {
  const network = await resolveRequestNetworkId();
  return NextResponse.json({
    network,
    options: DEMO_NETWORK_IDS.map((id) => ({
      id,
      label: networkLabel(id),
      enabled: isDemoNetworkSelectable(id),
    })),
  });
}
