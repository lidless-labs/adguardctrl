// content-guard: allow private-ipv4 file
import { describe, it, expect, afterEach } from "vitest";
import { startFakeAdGuard, FakeAdGuard } from "../fake-adguard.ts";
import { AdGuardClient } from "../../src/adguard-client.ts";
import { createAdguardQueryLogTool } from "../../src/tools/adguard_query_log.ts";

let fake: FakeAdGuard | null = null;
afterEach(async () => { if (fake) await fake.close(); fake = null; });

describe("adguard_query_log", () => {
  it("passes filter params as query string", async () => {
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=10&reason=FilteredBlackList&reason=FilteredSafeBrowsing&reason=FilteredParental&reason=FilteredInvalid&reason=FilteredSafeSearch&reason=FilteredBlockedService", status: 200, body: { data: [] } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    await tool.execute("id", { limit: 10, blocked_only: true });
    expect(fake.requests[0].path).toBe("/control/querylog?limit=10&reason=FilteredBlackList&reason=FilteredSafeBrowsing&reason=FilteredParental&reason=FilteredInvalid&reason=FilteredSafeSearch&reason=FilteredBlockedService");
    expect(fake.requests[0].path).not.toContain("response_status=");
  });

  it("passes explicit reason filters instead of blocked_only defaults", async () => {
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=5&reason=Rewrite&reason=RewriteRule", status: 200, body: { data: [] } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    await tool.execute("id", { limit: 5, blocked_only: true, reasons: ["Rewrite", "RewriteRule"] });
    expect(fake.requests[0].path).toBe("/control/querylog?limit=5&reason=Rewrite&reason=RewriteRule");
  });

  const toolFor = () => createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));

  it("pages backward using the exact upstream oldest value", async () => {
    const firstOldest = "2026-03-01T00:00:00.123456789+02:30";
    const secondOldest = "2026-01-01T00:00:00Z";
    const lastOldest = "2025-12-31T00:00:00Z";
    const first = { data: [{ time: "2026-03-02T00:00:00Z" }, { time: firstOldest }], oldest: firstOldest, extra: "preserved" };
    const second = { data: [{ time: "2026-02-28T00:00:00Z" }, { time: secondOldest }], oldest: secondOldest };
    const last = { data: [{ time: lastOldest }], oldest: lastOldest };
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=2", status: 200, body: first },
      { method: "GET", path: "/control/querylog?limit=2&older_than=2026-03-01T00%3A00%3A00.123456789%2B02%3A30", status: 200, body: second },
      { method: "GET", path: "/control/querylog?limit=2&older_than=2026-01-01T00%3A00%3A00Z", status: 200, body: last },
    ]);
    const tool = toolFor();
    const page = async (args: Record<string, unknown>) => JSON.parse((await tool.execute("id", { limit: 2, ...args })).content[0].text);
    const firstPage = await page({});
    expect(firstPage).toEqual({ ...first, next_older_than: first.oldest });
    const secondPage = await page({ older_than: firstPage.next_older_than });
    expect(secondPage).toEqual({ ...second, next_older_than: second.oldest });
    expect(await page({ older_than: secondPage.next_older_than })).toEqual({ ...last, next_older_than: null });
  });

  it("tells callers how to retry an oversized full page without skipping entries", async () => {
    const oldest = "2026-01-01T00:00:00Z";
    const row = { time: oldest, details: "x".repeat(100_000) };
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=2", status: 200, body: { data: [row, row], oldest } },
    ]);

    const result = await toolFor().execute("id", { limit: 2 });

    const payload = JSON.parse(result.content[0].text);
    expect(payload).toMatchObject({ truncated: true, hint: expect.stringMatching(/same cursor.*smaller limit/) });
    expect(payload).not.toHaveProperty("oldest");
    expect(payload).not.toHaveProperty("next_older_than");
    expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(90_000);
  });

  it("reports the output cap clearly at the minimum limit", async () => {
    const oldest = "2026-01-01T00:00:00Z";
    const data = [{ time: oldest, details: "x".repeat(100_000) }];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=1", status: 200, body: { data, oldest } },
    ]);

    const result = await toolFor().execute("id", { limit: 1 });

    const payload = JSON.parse(result.content[0].text);
    expect(payload).toMatchObject({ truncated: true, hint: expect.stringMatching(/minimum limit.*same cursor/) });
    expect(payload).not.toHaveProperty("next_older_than");
  });

  it.each([
    { data: [] },
    { data: [{}] },
    { data: [{}], oldest: "" },
    { data: [{}], oldest: "yesterday" },
    { data: [{}], oldest: 123 },
    { data: [{}, {}], oldest: "2026-01-01T00:00:00Z" },
  ])("returns a null cursor for an unusable page (%j)", async (body) => {
    fake = await startFakeAdGuard([{ method: "GET", path: "/control/querylog?limit=1", status: 200, body }]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 1 })).content[0].text);
    expect(payload).toEqual({ ...body, next_older_than: null });
  });

  it.each([null, 123, "", "yesterday", "2026-01-01", "2026-01-01T00:00:00", "2026-02-29T00:00:00Z", "2026-01-01T24:00:00Z", "2026-01-01T00:00:00+05:60"])("rejects an invalid cursor before creating a client (%j)", async (olderThan) => {
    const tool = createAdguardQueryLogTool(() => { throw new Error("unexpected client creation"); });
    await expect(tool.execute("id", { older_than: olderThan })).rejects.toThrow(/older_than.*timestamp/);
  });

  it("rejects a cursor with combined filters before creating a client", async () => {
    const tool = createAdguardQueryLogTool(() => { throw new Error("unexpected client creation"); });
    await expect(tool.execute("id", { client: "tablet", domain: "example.org", older_than: "2026-01-01T00:00:00Z" }))
      .rejects.toThrow(/older_than.*client.*domain/);
  });

  it("sends client as the server search and filters the domain locally", async () => {
    const entries = [
      { client: "192.0.2.5", client_info: { name: "Example Tablet" }, question: { name: "Ads.Example.org" } },
      { client: "192.0.2.5", client_info: { name: "Example Tablet" }, question: { name: "news.invalid" } },
    ];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=200&search=TABLET", status: 200, body: { data: entries, oldest: "2026-01-01T00:00:00Z" } },
    ]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 50, client: "TABLET", domain: "example.ORG" })).content[0].text);
    expect(fake.requests[0].path).toBe("/control/querylog?limit=200&search=TABLET");
    expect(fake.requests[0].path).not.toMatch(/search=[^&]*(?:\+|%20)/);
    expect(payload.data).toEqual([entries[0]]);
    expect(payload.truncated).toBe(false);
    expect(payload.next_older_than).toBeNull();
  });

  it("keeps a server client match whose IP was anonymized and client_info dropped", async () => {
    const entry = { client: "192.0.0.0", question: { name: "ads.example.org" } };
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=4&search=192.0.2.5", status: 200, body: { data: [entry] } },
    ]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 1, client: "192.0.2.5", domain: "ads.example.org" })).content[0].text);
    expect(payload.data).toEqual([entry]);
  });

  it("drops a server match that only came from the query name", async () => {
    const byName = { client: "192.0.2.9", client_info: { name: "Office PC" }, question: { name: "ads.example.org" } };
    const byClient = { client: "192.0.2.7", client_id: "ADS-laptop", question: { name: "ads.example.org" } };
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=8&search=ads", status: 200, body: { data: [byName, byClient] } },
    ]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 2, client: "ads", domain: "example.org" })).content[0].text);
    expect(payload.data).toEqual([byClient]);
  });

  it("treats a quoted domain as an exact match", async () => {
    const entries = [
      { client: "192.0.2.5", question: { name: "example.org" } },
      { client: "192.0.2.5", question: { name: "ads.example.org" } },
    ];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=8&search=192.0.2.5", status: 200, body: { data: entries } },
    ]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 2, client: "192.0.2.5", domain: '"Example.org"' })).content[0].text);
    expect(payload.data).toEqual([entries[0]]);
  });

  it("matches a Unicode domain against its punycode name and unicode_name", async () => {
    const entries = [
      { client: "192.0.2.5", question: { name: "xn--bcher-kva.example" } },
      { client: "192.0.2.5", question: { name: "other.example", unicode_name: "bücher.example" } },
    ];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=8&search=192.0.2.5", status: 200, body: { data: entries } },
    ]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 2, client: "192.0.2.5", domain: "bücher.example" })).content[0].text);
    expect(payload.data).toEqual(entries);
  });

  it.each([[undefined, 200, 50], [10, 40, 10]])("slices to limit and reports truncation (limit %s)", async (limit, fetchLimit, expected) => {
    const entries = Array.from({ length: fetchLimit }, () => ({ client: "192.0.2.5", question: { name: "ads.example.org" } }));
    fake = await startFakeAdGuard([
      { method: "GET", path: `/control/querylog?limit=${fetchLimit}&search=192.0.2.5`, status: 200, body: { data: entries, oldest: "2026-01-01T00:00:00Z" } },
    ]);
    const args = { client: "192.0.2.5", domain: "example.org", ...(limit ? { limit } : {}) };
    const payload = JSON.parse((await toolFor().execute("id", args)).content[0].text);
    expect(payload.data).toHaveLength(expected);
    expect(payload.truncated).toBe(true);
    expect(payload.truncation_note).toContain(`${fetchLimit}-entry`);
    expect(payload.next_older_than).toBeNull();
  });

  it("uses search for client-only filter", async () => {
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=50&search=192.0.2.5", status: 200, body: { data: [] } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    await tool.execute("id", { limit: 50, client: "192.0.2.5" });
    expect(fake.requests[0].path).toBe("/control/querylog?limit=50&search=192.0.2.5");
  });

  it("uses search for domain-only filter", async () => {
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=50&search=youtube.com", status: 200, body: { data: [] } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    await tool.execute("id", { limit: 50, domain: "youtube.com" });
    expect(fake.requests[0].path).toBe("/control/querylog?limit=50&search=youtube.com");
  });
});
