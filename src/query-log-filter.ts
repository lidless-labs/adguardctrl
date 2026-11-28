import { domainToASCII } from "node:url";

const QUERY_LOG_OVERFETCH_FACTOR = 4;
const QUERY_LOG_MAX_OVERFETCH = 500;

export function queryLogFetchLimit(limit: number): number {
  return Math.min(limit * QUERY_LOG_OVERFETCH_FACTOR, QUERY_LOG_MAX_OVERFETCH);
}

type Matcher = (value: unknown) => boolean;

/**
 * Mirror AdGuard Home's search term rules: a value wrapped in double quotes is a
 * case-insensitive exact match, anything else is a case-insensitive substring.
 */
function termMatcher(raw: string): Matcher {
  const quoted = raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"');
  const term = (quoted ? raw.slice(1, -1) : raw).toLowerCase();
  return (value) => {
    if (typeof value !== "string") return false;
    const candidate = value.toLowerCase();
    return quoted ? candidate === term : candidate.includes(term);
  };
}

function domainMatchers(raw: string): Matcher[] {
  const quoted = raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"');
  const bare = quoted ? raw.slice(1, -1) : raw;
  const ascii = domainToASCII(bare);
  const forms = ascii && ascii.toLowerCase() !== bare.toLowerCase() ? [bare, ascii] : [bare];
  return forms.map((form) => termMatcher(quoted ? `"${form}"` : form));
}

/**
 * Apply the domain filter to a batch that AdGuard Home already searched by client.
 * The server matches the client term against the stored IP, ClientID, client name
 * and query name before it anonymizes IPs, so the server result is trusted for the
 * client unless the client term also matches the query name. In that case the
 * entry is kept only when a visible client field matches too.
 */
export function filterCombinedQueryLog(
  log: Record<string, any>,
  clientFilter: string,
  domainFilter: string,
  limit: number,
  fetchLimit: number,
): Record<string, any> {
  const data = Array.isArray(log?.data) ? log.data : [];
  const clientMatches = termMatcher(clientFilter);
  const domainTests = domainMatchers(domainFilter);
  const filtered = data.filter((entry: any) => {
    const names = [entry?.question?.name, entry?.question?.unicode_name];
    if (!names.some((name) => domainTests.some((test) => test(name)))) return false;
    if (!names.some((name) => clientMatches(name))) return true;
    return [entry?.client, entry?.client_id, entry?.client_info?.name].some((value) => clientMatches(value));
  }).slice(0, limit);
  const truncated = data.length >= fetchLimit;

  return {
    ...log,
    data: filtered,
    truncated,
    ...(truncated ? {
      truncation_note: `The server returned the full ${fetchLimit}-entry fetch limit; additional matching entries may be omitted.`,
    } : {}),
  };
}
