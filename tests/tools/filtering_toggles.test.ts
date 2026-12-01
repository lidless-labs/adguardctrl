import { afterEach, describe, expect, it, vi } from "vitest";
import { AdGuardClient, AdGuardClientError } from "../../src/adguard-client.ts";
import { buildAllTools } from "../../src/tools/index.ts";
import { startFakeAdGuard, type FakeAdGuard, type FakeRoute } from "../fake-adguard.ts";

let fake: FakeAdGuard | undefined;
afterEach(async () => {
  await fake?.close();
  fake = undefined;
});

function findTool(name: string, getClient: () => AdGuardClient) {
  const tool = buildAllTools(getClient, () => { throw new Error("Unexpected Sync client"); })
    .find((entry) => entry.name === name);
  if (!tool) throw new Error(`Tool not registered: ${name}`);
  return tool;
}

function createClient() {
  if (!fake) throw new Error("Fake AdGuard is required");
  return new AdGuardClient({ url: fake.baseUrl, username: "u", password: "p" });
}

function statusRoutes(safebrowsing: unknown, parental: unknown): FakeRoute[] {
  return [
    { method: "GET", path: "/control/safebrowsing/status", status: 200, body: safebrowsing },
    { method: "GET", path: "/control/parental/status", status: 200, body: parental },
  ];
}

describe("adguard_get_filtering_toggles", () => {
  it.each([
    [{ enabled: true }, { enabled: false, sensitivity: 13 }, { enabled: true }, { enabled: false }],
    [{}, { enabled: true }, { enabled: false, unknown: true }, { enabled: true }],
    [{ enabled: false }, { enabled: "true" }, { enabled: false }, { enabled: false, unknown: true }],
    [null, "", { enabled: false, unknown: true }, { enabled: false, unknown: true }],
  ])("normalizes SafeBrowsing %j and parental %j independently", async (safeBody, parentalBody, safebrowsing, parental) => {
    fake = await startFakeAdGuard(statusRoutes(safeBody, parentalBody));
    const getClient = vi.fn(createClient);
    const tool = findTool("adguard_get_filtering_toggles", getClient);
    const result = await tool.execute("id", { instance: "secondary" });
    expect(getClient).toHaveBeenCalledExactlyOnceWith("secondary");
    expect(JSON.parse(result.content[0].text)).toEqual({ safebrowsing, parental });
    expect(fake.requests.map(({ method, path, body }) => ({ method, path, body })))
      .toEqual(expect.arrayContaining([
        { method: "GET", path: "/control/safebrowsing/status", body: "" },
        { method: "GET", path: "/control/parental/status", body: "" },
      ]));
    expect(fake.requests).toHaveLength(2);
  });

  it.each(["/control/safebrowsing/status", "/control/parental/status"])("propagates failure from %s", async (path) => {
    const routes = statusRoutes({ enabled: true }, { enabled: false })
      .map((route) => route.path === path ? { ...route, status: 403, body: { message: "denied" } } : route);
    fake = await startFakeAdGuard(routes);
    const tool = findTool("adguard_get_filtering_toggles", createClient);
    await expect(tool.execute("id", {})).rejects.toThrow(new AdGuardClientError(403, "denied"));
  });
});

describe("adguard_toggle_parental", () => {
  it.each([
    { enabled: true, path: "/control/parental/enable" },
    { enabled: false, path: "/control/parental/disable" },
  ])("POSTs $path with an empty body", async ({ enabled, path }) => {
    fake = await startFakeAdGuard([{ method: "POST", path, status: 200, body: "" }]);
    const getClient = vi.fn(createClient);
    const tool = findTool("adguard_toggle_parental", getClient);
    const result = await tool.execute("id", { confirm: true, enabled, instance: "secondary", destructive: true });
    expect(getClient).toHaveBeenCalledExactlyOnceWith("secondary");
    expect(JSON.parse(result.content[0].text)).toEqual({ set: true, enabled });
    expect(fake.requests.map(({ method, path, body }) => ({ method, path, body })))
      .toEqual([{ method: "POST", path, body: "" }]);
  });
});
