import { Type } from "@sinclair/typebox";
import type { ClientFactory } from "./_util.ts";
import { InstanceArg, jsonToolResult } from "./_util.ts";
import { filterCombinedQueryLog, queryLogFetchLimit } from "../query-log-filter.ts";

const Schema = Type.Object({
  instance: InstanceArg,
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500, description: "Max entries to return. Default 50." })),
  client: Type.Optional(Type.String({ description: "Case-insensitive substring filter for the visible client IP, client_id, or client_info.name. When combined with domain, this is applied locally because the server may anonymize client IPs." })),
  domain: Type.Optional(Type.String({ description: "Case-insensitive substring filter for question.name (including IDN ASCII and unicode names). When combined with client, this is sent as the server search term." })),
  blocked_only: Type.Optional(Type.Boolean({ description: "When true, only return blocked queries using AGH's modern `reason` filter." })),
  reasons: Type.Optional(Type.Array(Type.Union([
    Type.Literal("NotFilteredNotFound"),
    Type.Literal("NotFilteredWhiteList"),
    Type.Literal("NotFilteredError"),
    Type.Literal("FilteredBlackList"),
    Type.Literal("FilteredSafeBrowsing"),
    Type.Literal("FilteredParental"),
    Type.Literal("FilteredInvalid"),
    Type.Literal("FilteredSafeSearch"),
    Type.Literal("FilteredBlockedService"),
    Type.Literal("Rewrite"),
    Type.Literal("RewriteEtcHosts"),
    Type.Literal("RewriteRule"),
  ]), { description: "Filter by one or more AGH FilteringReason values. Takes precedence over blocked_only." })),
}, { additionalProperties: false });

const BLOCKED_REASONS = [
  "FilteredBlackList",
  "FilteredSafeBrowsing",
  "FilteredParental",
  "FilteredInvalid",
  "FilteredSafeSearch",
  "FilteredBlockedService",
];

export function createAdguardQueryLogTool(getClient: ClientFactory) {
  return {
    name: "adguard_query_log",
    label: "adguard: query log",
    description: "Read recent DNS queries via GET /control/querylog. Filter by client, domain, blocked-only, or specific FilteringReason values. Client and domain filters use case-insensitive substring matching; when both are supplied, domain is sent as the server search term and client is matched locally against visible client fields because AdGuard Home may anonymize client IPs. Combined filters over-fetch up to 500 entries and report when the full requested fetch batch is returned.",
    parameters: Schema,
    execute: async (_id: string, raw: Record<string, unknown>) => {
      const args = raw as { instance?: string; limit?: number; client?: string; domain?: string; blocked_only?: boolean; reasons?: string[] };
      const params = new URLSearchParams();
      const limit = args.limit ?? 50;
      const combinedFilters = Boolean(args.client && args.domain);
      const fetchLimit = combinedFilters ? queryLogFetchLimit(limit) : limit;
      params.set("limit", String(fetchLimit));
      const reasons = args.reasons && args.reasons.length > 0 ? args.reasons : args.blocked_only ? BLOCKED_REASONS : [];
      for (const reason of reasons) params.append("reason", reason);
      if (combinedFilters) {
        // Query names remain intact when client IPs are anonymized, so filter visible client fields locally.
        params.set("search", args.domain!);
      } else if (args.client || args.domain) {
        params.set("search", args.client || args.domain!);
      }
      const client = getClient(args.instance);
      const log = await client.get(`/control/querylog?${params.toString()}`) as Record<string, any>;
      if (!combinedFilters) return jsonToolResult(log);
      return jsonToolResult(filterCombinedQueryLog(log, args.client!, args.domain!, limit, fetchLimit));
    },
  };
}
