import { domainToASCII } from "node:url";

const QUERY_LOG_OVERFETCH_FACTOR = 4;
const QUERY_LOG_MAX_OVERFETCH = 500;

export function queryLogFetchLimit(limit: number): number {
  return Math.min(limit * QUERY_LOG_OVERFETCH_FACTOR, QUERY_LOG_MAX_OVERFETCH);
}

function containsFold(value: unknown, term: string): boolean {
  return typeof value === "string" && value.toLowerCase().includes(term.toLowerCase());
}

/** Apply the second combined querylog filter after AGH has fetched a bounded batch. */
export function filterCombinedQueryLog(
  log: Record<string, any>,
  clientFilter: string,
  domainFilter: string,
  limit: number,
  fetchLimit: number,
): Record<string, any> {
  const data = Array.isArray(log?.data) ? log.data : [];
  const domainAscii = domainToASCII(domainFilter);
  const domainTerms = domainAscii && domainAscii.toLowerCase() !== domainFilter.toLowerCase()
    ? [domainFilter, domainAscii]
    : [domainFilter];
  const filtered = data.filter((entry: any) => {
    const clientMatches = [entry?.client, entry?.client_id, entry?.client_info?.name]
      .some((value) => containsFold(value, clientFilter));
    const domainNames = [entry?.question?.name, entry?.question?.unicode_name];
    const domainMatches = domainNames.some((name) =>
      domainTerms.some((term) => containsFold(name, term)));
    return clientMatches && domainMatches;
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
