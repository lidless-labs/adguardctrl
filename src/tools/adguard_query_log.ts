import { Type } from "@sinclair/typebox";
import type { ClientFactory } from "./_util.ts";
import { InstanceArg, jsonToolResult } from "./_util.ts";
import { isQueryLogCursor, nextQueryLogCursor, queryLogJsonResult } from "../query-log-cursor.ts";
import { filterCombinedQueryLog, queryLogFetchLimit } from "../query-log-filter.ts";

const Schema = Type.Object({
  instance: InstanceArg,
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 500, description: "Max entries to return. Default 50." })),
  older_than: Type.Optional(Type.String({ description: "ISO 8601 timestamp with a timezone. Pass next_older_than from the previous page. Unavailable with combined client and domain filters." })),
  client: Type.Optional(Type.String({ description: "Client filter sent as AdGuard Home's search term. It matches the client IP, ClientID or client name as a case-insensitive substring, or exactly when wrapped in double quotes." })),
  domain: Type.Optional(Type.String({ description: "Domain filter on question.name, matched as a case-insensitive substring (or exactly when wrapped in double quotes), including IDN and punycode forms. When combined with client, it is applied locally to the client search results." })),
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
    description: "Read recent DNS queries via GET /control/querylog. Filter by client, domain, blocked-only, or specific FilteringReason values. Client and domain filters use case-insensitive substring matching; when both are supplied, client is sent as the server search term, which AdGuard Home matches before it anonymizes IPs, and the domain is filtered locally because query names are never anonymized. Combined filters over-fetch up to 500 entries and report when the full requested fetch batch is returned.",
    parameters: Schema,
    execute: async (_id: string, raw: Record<string, unknown>) => {
      const args = raw as { instance?: string; limit?: number; client?: string; domain?: string; blocked_only?: boolean; reasons?: string[] };
      const params = new URLSearchParams();
      const limit = args.limit ?? 50;
      const combinedFilters = Boolean(args.client && args.domain);
      const fetchLimit = combinedFilters ? queryLogFetchLimit(limit) : limit;
      params.set("limit", String(fetchLimit));
      if (raw.older_than !== undefined) {
        if (!isQueryLogCursor(raw.older_than)) throw new Error("older_than must be an ISO 8601 timestamp with a timezone");
        if (combinedFilters) throw new Error("older_than cannot be used with both client and domain filters");
        params.set("older_than", raw.older_than);
      }
      const reasons = args.reasons && args.reasons.length > 0 ? args.reasons : args.blocked_only ? BLOCKED_REASONS : [];
      for (const reason of reasons) params.append("reason", reason);
      if (combinedFilters) {
        // AdGuard Home matches the client term before it anonymizes IPs, so the server handles client and the domain is filtered locally.
        params.set("search", args.client!);
      } else if (args.client || args.domain) {
        params.set("search", args.client || args.domain!);
      }
      const client = getClient(args.instance);
      const log = await client.get(`/control/querylog?${params.toString()}`) as Record<string, any>;
      if (!combinedFilters) return queryLogJsonResult({ ...log, next_older_than: nextQueryLogCursor(log, limit) }, limit);
      const filtered = filterCombinedQueryLog(log, args.client!, args.domain!, limit, fetchLimit);
      return jsonToolResult({ ...filtered, next_older_than: null });
    },
  };
}
