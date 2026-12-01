import { Type } from "@sinclair/typebox";
import type { AdGuardClient } from "../adguard-client.ts";
import type { ClientFactory } from "./_util.ts";
import { InstanceArg, jsonToolResult } from "./_util.ts";

const Schema = Type.Object({ instance: InstanceArg }, { additionalProperties: false });

function normalizeToggle(status: { enabled?: unknown } | null | undefined) {
  const enabled = status?.enabled;
  return typeof enabled === "boolean" ? { enabled } : { enabled: false, unknown: true as const };
}

export async function getFilteringToggles(client: AdGuardClient) {
  const [safebrowsing, parental] = await Promise.all([
    client.get<{ enabled?: unknown } | null | undefined>("/control/safebrowsing/status"),
    client.get<{ enabled?: unknown } | null | undefined>("/control/parental/status"),
  ]);
  return { safebrowsing: normalizeToggle(safebrowsing), parental: normalizeToggle(parental) };
}

export function createAdguardGetFilteringTogglesTool(getClient: ClientFactory) {
  return {
    name: "adguard_get_filtering_toggles",
    label: "adguard: get filtering toggles",
    description: "Read global SafeBrowsing and parental filtering status. A missing or invalid enabled value returns enabled:false with unknown:true for that feature.",
    parameters: Schema,
    execute: async (_id: string, raw: Record<string, unknown>) => {
      const args = raw as { instance?: string };
      const toggles = await getFilteringToggles(getClient(args.instance));
      return jsonToolResult(toggles);
    },
  };
}
