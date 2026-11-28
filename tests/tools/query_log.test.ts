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

  it("uses a partial domain server search and locally matches a partial client name", async () => {
    const entries = [
      { client: "192.0.2.5", client_id: "device-001", client_info: { name: "Example Tablet" }, question: { name: "Ads.Example.org" } },
      { client: "192.0.2.6", client_id: "tablet-2", client_info: { name: "Example Tablet" }, question: { name: "news.invalid" } },
      { client: "192.0.2.6", client_info: { name: "Office PC" }, question: { name: "ads.example.org" } },
    ];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=200&search=example.org", status: 200, body: { data: entries } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    const result = await tool.execute("id", { limit: 50, client: "Tablet", domain: "example.org" });
    const payload = JSON.parse(result.content[0].text);
    expect(fake.requests[0].path).toBe("/control/querylog?limit=200&search=example.org");
    expect(fake.requests[0].path).not.toMatch(/search=[^&]*(?:\+|%20)/);
    expect(payload.data).toEqual([entries[0]]);
    expect(payload.truncated).toBe(false);
  });

  it("keeps matches with an anonymized client and no client_info", async () => {
    const entry = { client: "192.0.2.0", question: { name: "ads.example.org" } };
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=4&search=ads.example.org", status: 200, body: { data: [entry] } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    const result = await tool.execute("id", { limit: 1, client: "192.0.2", domain: "ads.example.org" });
    const payload = JSON.parse(result.content[0].text);
    expect(fake.requests[0].path).toBe("/control/querylog?limit=4&search=ads.example.org");
    expect(payload.data).toEqual([entry]);
  });

  it("matches a Unicode domain against its punycode name and unicode_name", async () => {
    const entries = [
      { client: "192.0.2.5", question: { name: "xn--bcher-kva.example" } },
      { client: "192.0.2.5", question: { name: "other.example", unicode_name: "bücher.example" } },
    ];
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=8&search=b%C3%BCcher.example", status: 200, body: { data: entries } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    const result = await tool.execute("id", { limit: 2, client: "192.0.2", domain: "bücher.example" });
    const payload = JSON.parse(result.content[0].text);
    expect(fake.requests[0].path).toBe("/control/querylog?limit=8&search=b%C3%BCcher.example");
    expect(payload.data).toEqual(entries);
  });

  it("reports truncation when the default over-fetch batch is full", async () => {
    const entries = Array.from({ length: 200 }, (_, index) => ({
      client: "192.0.2.5",
      client_info: { name: index < 2 ? "Example Tablet" : "Other Client" },
      question: { name: "ads.example.org" },
    }));
    fake = await startFakeAdGuard([
      { method: "GET", path: "/control/querylog?limit=200&search=example.org", status: 200, body: { data: entries } },
    ]);
    const tool = createAdguardQueryLogTool(() => new AdGuardClient({ url: fake!.baseUrl, username: "u", password: "p" }));
    const result = await tool.execute("id", { client: "Tablet", domain: "example.org" });
    const payload = JSON.parse(result.content[0].text);
    expect(payload.data).toHaveLength(2);
    expect(payload.truncated).toBe(true);
    expect(payload.truncation_note).toContain("200-entry");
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
