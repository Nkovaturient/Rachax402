import { cookies } from "next/headers";
import { normalizeCdpNetworkId } from "@/app/api/agent/network-config";
import {
  NETWORK_BASE_SEPOLIA,
  NETWORK_COOKIE,
  type DemoNetworkId,
  isDemoNetworkSelectable,
  parseDemoNetworkId,
} from "@/lib/network/selection";

/** Cookie wins. Env NETWORK_ID is the fallback. Unready networks are ignored. */
export async function resolveRequestNetworkId(): Promise<DemoNetworkId> {
  const jar = await cookies();
  const fromCookie = parseDemoNetworkId(jar.get(NETWORK_COOKIE)?.value);
  if (fromCookie && isDemoNetworkSelectable(fromCookie)) return fromCookie;

  const fromEnv = parseDemoNetworkId(normalizeCdpNetworkId());
  if (fromEnv && isDemoNetworkSelectable(fromEnv)) return fromEnv;
  return NETWORK_BASE_SEPOLIA;
}
