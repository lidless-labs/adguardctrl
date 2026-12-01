import { afterEach, describe, expect, it, vi } from "vitest";
import { AdGuardClient } from "../../src/adguard-client.ts";
import { AdGuardSyncClient } from "../../src/adguard-sync-client.ts";
import { buildAllTools } from "../../src/tools/index.ts";
import { startFakeAdGuard, type FakeAdGuard } from "../fake-adguard.ts";

let fake: FakeAdGuard | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await fake?.close();
  fake = undefined;
});

async function setup(body: unknown) {
  const server = await startFakeAdGuard([{ method: "POST", path: "/control/clients/search", status: 200, body }]);
  fake = server;
  const getClient = vi.fn(() => new AdGuardClient({ url: server.baseUrl, username: "u", password: "p" }));
  const tool = buildAllTools(getClient, () => new AdGuardSyncClient({ url: server.baseUrl }))
    .find((candidate) => candidate.name === "adguard_find_clients");
  if (!tool) throw new Error("adguard_find_clients is missing from the registry");
  return { server, tool, getClient };
}

describe("adguard_find_clients", () => {
  it("posts the exact identifier list as JSON and preserves matched records", async () => {
    const body = [{ "192.0.2.10": { name: "laptop", filtering_enabled: true, blocked_services: ["youtube"] } }];
    const { server, tool, getClient } = await setup(body);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await tool.execute("id", { ids: ["192.0.2.10", "192.0.2.0/24", "02:00:00:00:00:01", "tablet"], instance: "secondary" });
    expect(getClient).toHaveBeenCalledExactlyOnceWith("secondary");
    expect(server.requests).toHaveLength(1);
    expect(server.requests[0]).toMatchObject({ method: "POST", path: "/control/clients/search" });
    expect(new Headers(fetchSpy.mock.calls[0][1]?.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(server.requests[0].body)).toEqual({
      clients: [{ id: "192.0.2.10" }, { id: "192.0.2.0/24" }, { id: "02:00:00:00:00:01" }, { id: "tablet" }],
    });
    expect(JSON.parse(result.content[0].text)).toEqual(body);
  });

  it("preserves an empty result and accepts the maximum batch size", async () => {
    const { server, tool } = await setup([]);
    const result = await tool.execute("id", { ids: Array.from({ length: 50 }, (_, i) => `client-${i}`) });
    expect(server.requests).toHaveLength(1);
    expect(JSON.parse(server.requests[0].body).clients).toHaveLength(50);
    expect(JSON.parse(result.content[0].text)).toEqual([]);
  });

  it.each([undefined, "tablet", [], [""], [" \t"], [42], Array(51).fill("tablet")].map((ids) => ({ ids })))(
    "rejects invalid ids before selecting an instance ($ids)", async ({ ids }) => {
      const { server, tool, getClient } = await setup([]);
      await expect(tool.execute("id", { ids })).rejects.toThrow(/1 to 50 nonempty/);
      expect(getClient).not.toHaveBeenCalled();
      expect(server.requests).toEqual([]);
    },
  );
});
