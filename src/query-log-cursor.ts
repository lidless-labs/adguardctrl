import { jsonToolResult } from "./tools/_util.ts";

// AdGuard Home parses older_than as RFC3339Nano.
const CURSOR_PATTERN = /^(\d{4}-(?:0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

export function isQueryLogCursor(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = CURSOR_PATTERN.exec(value);
  if (!match) return false;

  // Date parsing can roll an invalid day into the next month. Check the
  // calendar date at midnight UTC without changing the cursor's time or offset.
  const [, date, day] = match;
  return new Date(`${date}T00:00:00Z`).getUTCDate() === Number(day);
}

export function nextQueryLogCursor(log: { data?: unknown; oldest?: unknown } | null, limit: number): string | null {
  if (Array.isArray(log?.data) && log.data.length === limit && isQueryLogCursor(log.oldest)) {
    return log.oldest;
  }
  return null;
}

export function queryLogRetryHint(limit: number): string {
  return limit === 1
    ? "This page exceeds the output cap at the minimum limit. Keep the same cursor and narrow the filters if appropriate."
    : "Retry this page with the same cursor and a smaller limit.";
}

export function queryLogJsonResult(log: unknown, limit: number): ReturnType<typeof jsonToolResult> {
  const result = jsonToolResult(log);
  const cap = result.structuredContent;
  if (cap?.truncated !== true) return result;

  // The upstream cursor advances past the omitted rows. Ask callers to retry the page.
  const retry = {
    ...cap,
    returnedBytes: 0,
    hint: queryLogRetryHint(limit),
  };
  return { ...jsonToolResult(retry), structuredContent: retry };
}
