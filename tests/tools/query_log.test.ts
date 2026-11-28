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

  it("sends client as the server search and filters the domain locally", async () => {
    const entries = [
      { client: "192.0.2.5", client_info: { name: "Example Tablet" }, question: { name: "Ads.Example.org" } },
      { client: "192.0.2.5", client_info: { name: "Example Tablet" }, question: { name: "news.invalid" } },
    ];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=200&search=TABLET", status: 200, body: { data: entries } },
    ]);
    const payload = JSON.parse((await toolFor().execute("id", { limit: 50, client: "TABLET", domain: "example.ORG" })).content[0].text);
    expect(fake.requests[0].path).toBe("/control/querylog?limit=200&search=TABLET");
    expect(fake.requests[0].path).not.toMatch(/search=[^&]*(?:\+|%20)/);
    expect(payload.data).toEqual([entries[0]]);
    expect(payload.truncated).toBe(false);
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
      { method: "GET", path: `/control/querylog?limit=${fetchLimit}&search=192.0.2.5`, status: 200, body: { data: entries } },
    ]);
    const args = { client: "192.0.2.5", domain: "example.org", ...(limit ? { limit } : {}) };
    const payload = JSON.parse((await toolFor().execute("id", args)).content[0].text);
    expect(payload.data).toHaveLength(expected);
    expect(payload.truncated).toBe(true);
    expect(payload.truncation_note).toContain(`${fetchLimit}-entry`);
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
