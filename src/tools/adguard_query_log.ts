import { Type } from "@sinclair/typebox";
import type { ClientFactory } from "./_util.ts";
import { InstanceArg, jsonToolResult } from "./_util.ts";

const Schema = Type.Object({
  instance: InstanceArg,
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500, description: "Max entries to return. Default 50." })),
  client: Type.Optional(Type.String({ description: "Case-insensitive substring filter for the entry's client IP, client_id, or client_info.name. When combined with domain, this is sent as the server search term." })),
  domain: Type.Optional(Type.String({ description: "Case-insensitive substring filter for question.name. When combined with client, this is applied locally after fetching a bounded set of client matches." })),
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
    description: "Read recent DNS queries via GET /control/querylog. Filter by client, domain, blocked-only, or specific FilteringReason values. Client and domain filters use case-insensitive substring matching; when both are supplied, client is sent as the server search term and domain is matched against question.name locally. Combined filters over-fetch up to 500 entries and report when that scan cap is reached.",
    parameters: Schema,
    execute: async (_id: string, raw: Record<string, unknown>) => {
      const args = raw as { instance?: string; limit?: number; client?: string; domain?: string; blocked_only?: boolean; reasons?: string[] };
      const params = new URLSearchParams();
      const limit = args.limit ?? 50;
      const combinedFilters = Boolean(args.client && args.domain);
      const fetchLimit = combinedFilters ? Math.min(limit * 4, 500) : limit;
      params.set("limit", String(fetchLimit));
      const reasons = args.reasons && args.reasons.length > 0 ? args.reasons : args.blocked_only ? BLOCKED_REASONS : [];
      for (const reason of reasons) params.append("reason", reason);
      if (combinedFilters) {
        // The client term is typically narrower, especially when it is a client IP and the domain is shared.
        params.set("search", args.client!);
      } else if (args.client || args.domain) {
        params.set("search", args.client ?? args.domain!);
      }
      const client = getClient(args.instance);
      const log = await client.get(`/control/querylog?${params.toString()}`) as Record<string, any>;
      if (!combinedFilters) return jsonToolResult(log);

      const data = Array.isArray(log?.data) ? log.data : [];
      const clientTerm = args.client!.toLowerCase();
      const domainTerm = args.domain!.toLowerCase();
      const filtered = data.filter((entry: any) => {
        const clientMatches = [entry?.client, entry?.client_id, entry?.client_info?.name]
          .some((value) => typeof value === "string" && value.toLowerCase().includes(clientTerm));
        const domainMatches = typeof entry?.question?.name === "string" && entry.question.name.toLowerCase().includes(domainTerm);
        return clientMatches && domainMatches;
      }).slice(0, limit);
      const truncated = fetchLimit === 500 && data.length >= fetchLimit;
      return jsonToolResult({
        ...log,
        data: filtered,
        truncated,
        ...(truncated ? { truncation_note: "The combined-filter scan reached the 500-entry cap; additional matching entries may be omitted." } : {}),
      });
    },
  };
}
