import { Type } from "@sinclair/typebox";
import type { AdGuardClient } from "../adguard-client.ts";
import type { ClientFactory } from "./_util.ts";
import { InstanceArg, jsonToolResult } from "./_util.ts";

const MAX_CLIENT_IDS = 50;
const NONBLANK_ID = /\S/;
export const CLIENT_SEARCH_IDS_ERROR = `client lookup requires 1 to ${MAX_CLIENT_IDS} nonempty identifiers`;

const Schema = Type.Object({
  instance: InstanceArg,
  ids: Type.Array(Type.String({ minLength: 1, pattern: NONBLANK_ID.source }), {
    minItems: 1,
    maxItems: MAX_CLIENT_IDS,
    description: "Exact IP addresses, CIDRs, MAC addresses, or ClientIDs to look up.",
  }),
}, { additionalProperties: false });

export function areClientSearchIds(value: unknown): value is string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_CLIENT_IDS) return false;
  for (const id of value) {
    if (typeof id !== "string" || !NONBLANK_ID.test(id)) return false;
  }
  return true;
}

export function searchClients(client: AdGuardClient, ids: string[]) {
  // AdGuard Home uses POST for this read-only lookup. It does not change client settings.
  return client.post("/control/clients/search", { clients: ids.map((id) => ({ id })) });
}

export function createAdguardFindClientsTool(getClient: ClientFactory) {
  return {
    name: "adguard_find_clients",
    label: "adguard: find clients",
    description: "Find configured client records by exact IP address, CIDR, MAC address, or ClientID via POST /control/clients/search.",
    parameters: Schema,
    execute: async (_id: string, raw: Record<string, unknown>) => {
      const { ids, instance } = raw;
      if (!areClientSearchIds(ids)) throw new Error(CLIENT_SEARCH_IDS_ERROR);
      return jsonToolResult(await searchClients(getClient(instance as string | undefined), ids));
    },
  };
}
