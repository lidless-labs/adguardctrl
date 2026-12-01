import { randomUUID } from "node:crypto";
import { request, type OutgoingHttpHeaders } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { createHttpServer, type HttpServerHandle } from "../src/http.ts";
import { startFakeAdGuard, type FakeAdGuard } from "./fake-adguard.ts";
import { redact } from "../src/security.ts";

const TOKEN = randomUUID();
const env = {
  ADGUARD_DEFAULT_INSTANCE: "primary",
  ADGUARD_PRIMARY_URL: "https://adguard.example.com",
  ADGUARD_PRIMARY_USERNAME: "test-admin-username-at-least-32-characters",
  ADGUARD_PRIMARY_PASSWORD: "test-upstream-secret-at-least-32-characters",
  ADGUARDHOME_SYNC_URL: "https://sync.example.com",
  ADGUARDHOME_SYNC_USERNAME: "sync-admin-username-at-least-32-characters",
  ADGUARDHOME_SYNC_PASSWORD: "test-sync-secret-at-least-32-characters",
  ADGUARD_MCP_HTTP_TOKEN: TOKEN,
  ADGUARD_MCP_HTTP_PORT: "0",
  ADGUARD_MCP_HTTP_HOST: undefined,
};
let http: HttpServerHandle | undefined;
let fake: FakeAdGuard | undefined;
const connections: { client: Client; transport: StreamableHTTPClientTransport }[] = [];
afterEach(async () => {
  for (const { client, transport } of connections.splice(0)) {
    await transport.terminateSession().catch(() => undefined);
    await client.close();
  }
  await http?.close();
  await fake?.close();
  http = undefined;
  fake = undefined;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function configure(extra = {}) {
  for (const [name, value] of Object.entries({ ...env, ...extra })) vi.stubEnv(name, value);
}
async function start(extra = {}) {
  configure(extra);
  http = await createHttpServer();
  return `http://localhost:${http.port}`;
}
async function rawGet(path: string, headers: OutgoingHttpHeaders = {}) {
  return new Promise<number | undefined>((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port: http!.port, path, headers }, (res) => {
      res.on("error", reject);
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.end();
  });
}
async function connect(url: string) {
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
  });
  const client = new Client({ name: "http-test", version: "1" });
  connections.push({ client, transport });
  await client.connect(transport);
  return { client, transport };
}

describe("authenticated Streamable HTTP", () => {
  it.each([undefined, "Bearer wrong-token"])("rejects invalid authentication: %s", async (authorization) => {
    const url = await start();
    const response = await fetch(`${url}/mcp`, { method: "POST", headers: authorization ? { authorization } : {} });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it("exposes only liveness without authentication", async () => {
    const response = await fetch(`${await start()}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("lists tools using the SDK client and terminates its session", async () => {
    const url = await start();
    const { client, transport } = await connect(url);
    const result = await client.listTools();
    expect(result.tools).toHaveLength(53);
    expect(result.tools.some((t) => t.name === "adguard_status")).toBe(true);
    expect(result.tools.find((t) => t.name === "adguard_get_filtering_toggles")?.annotations)
      .toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(result.tools.find((t) => t.name === "adguard_toggle_parental")?.annotations)
      .toMatchObject({ readOnlyHint: false, destructiveHint: true });
    const id = transport.sessionId;
    expect(id).toBeTruthy();
    await transport.terminateSession();
    const stale = await fetch(`${url}/mcp`, {
      headers: { authorization: `Bearer ${TOKEN}`, "mcp-session-id": id!, accept: "text/event-stream" },
    });
    expect(stale.status).toBe(404);
  });

  it.each([
    { origin: "https://evil.example.com" },
    { origin: "null" },
    { origin: "http://localhost.evil.example.com" },
    { origin: "http://127.0.0.2" },
    { host: "evil.example.com" },
    { host: "localhost@evil.example.com" },
  ])("rejects rebinding headers %j", async (headers) => {
    await start();
    expect(await rawGet("/mcp", { ...headers, authorization: `Bearer ${TOKEN}` })).toBe(403);
  });

  it.each(["localhost", "127.0.0.1", "[::1]"])("accepts literal loopback Host and Origin %s", async (host) => {
    await start();
    expect(await rawGet("/mcp", { host: `${host}:3111`, origin: `http://${host}:3111` })).toBe(401);
  });

  it.each([
    "/mcp?probe=1", "/healthz?probe=1", "/mcp/", "/healthz/", "/./mcp", "/./healthz", "/%6dcp",
  ])("rejects the nonliteral request target %s", async (path) => {
    await start();
    expect(await rawGet(path, { authorization: `Bearer ${TOKEN}` })).toBe(404);
  });

  it("ignores HTTP allowlist environment variables", async () => {
    await start({
      ADGUARD_MCP_HTTP_ALLOWED_HOSTS: "allowlisted.example.com",
      ADGUARD_MCP_HTTP_ALLOWED_ORIGINS: "https://allowlisted.example.com",
    });
    expect(await rawGet("/healthz", { host: "allowlisted.example.com" })).toBe(403);
    expect(await rawGet("/healthz", { origin: "https://allowlisted.example.com" })).toBe(403);
  });

  it.each([undefined, "", "   ", env.ADGUARD_PRIMARY_USERNAME, env.ADGUARD_PRIMARY_PASSWORD,
    env.ADGUARDHOME_SYNC_USERNAME, env.ADGUARDHOME_SYNC_PASSWORD,
    ...[`${env.ADGUARD_PRIMARY_USERNAME}:${env.ADGUARD_PRIMARY_PASSWORD}`,
      `${env.ADGUARDHOME_SYNC_USERNAME}:${env.ADGUARDHOME_SYNC_PASSWORD}`].flatMap((pair) => [
      pair, Buffer.from(pair).toString("base64"), `Basic ${Buffer.from(pair).toString("base64")}`,
    ]),
  ])("refuses missing, blank, or reused credentials (%#)", async (token) => {
    configure({ ADGUARD_MCP_HTTP_TOKEN: token });
    await expect(createHttpServer()).rejects.toThrow(token?.trim() ? /must differ/ : /required and must not be blank/);
  });

  it("checks Sync aliases and URL userinfo credentials", async () => {
    configure({ ADGUARDHOME_SYNC_URL: undefined, ADGUARDHOME_SYNC_USERNAME: undefined,
      ADGUARDHOME_SYNC_PASSWORD: undefined, ADGUARD_SYNC_URL: "https://sync.example.com",
      ADGUARD_SYNC_USERNAME: "alias-admin", ADGUARD_SYNC_PASSWORD: "alias-secret-at-least-32-characters",
      ADGUARD_MCP_HTTP_TOKEN: "alias-secret-at-least-32-characters" });
    await expect(createHttpServer()).rejects.toThrow(/must differ/);
    configure({ ADGUARD_PRIMARY_URL: "https://url-admin:url%2Dsecret-at-least-32-characters@adguard.example.com",
      ADGUARD_MCP_HTTP_TOKEN: "url-secret-at-least-32-characters" });
    await expect(createHttpServer()).rejects.toThrow(/must differ/);
  });

  it("registers the HTTP token for redaction", async () => {
    await start();
    expect(redact(`Bearer ${TOKEN}`)).toBe("Bearer REDACTED");
  });

  it("refuses a token shorter than 32 characters", async () => {
    configure({ ADGUARD_MCP_HTTP_TOKEN: "a".repeat(31) });
    await expect(createHttpServer()).rejects.toThrow(/at least 32 characters/);
  });

  it.each(["0.0.0.0", "::", "[::]"])("refuses wildcard bind host %s", async (host) => {
    configure({ ADGUARD_MCP_HTTP_HOST: host });
    await expect(createHttpServer()).rejects.toThrow(/not a wildcard/);
  });

  it("accepts a token with surrounding whitespace from a secrets file", async () => {
    const url = await start({ ADGUARD_MCP_HTTP_TOKEN: `  ${TOKEN}\n` });
    const { client } = await connect(url);
    expect((await client.listTools()).tools).toHaveLength(53);
  });

  it.each(["-1", "65536", "abc", "3000suffix", "1.5"])("refuses invalid port %s", async (port) => {
    configure({ ADGUARD_MCP_HTTP_PORT: port });
    await expect(createHttpServer()).rejects.toThrow(/ADGUARD_MCP_HTTP_PORT/);
  });

  it("limits request bytes before JSON parsing", async () => {
    const url = await start();
    const response = await fetch(`${url}/mcp`, {
      method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: "x".repeat(1_048_577),
    });
    expect(response.status).toBe(413);
  });

  it("limits chunked bodies without a Content-Length", async () => {
    const url = await start();
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(`${url}/mcp`, {
        method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      }, (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      });
      req.on("error", reject);
      req.write("x".repeat(600_000));
      req.end("x".repeat(600_000));
    });
    expect(status).toBe(413);
  });

  it("expires idle sessions even with an SSE channel open", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const url = await start();
    const initialized = await fetch(`${url}/mcp`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${TOKEN}`, "content-type": "application/json", accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method: "initialize",
        params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "idle-test", version: "1" } },
      }),
    });
    expect(initialized.status).toBe(200);
    await initialized.json();
    const id = initialized.headers.get("mcp-session-id")!;
    expect(id).toBeTruthy();
    const headers = { authorization: `Bearer ${TOKEN}`, "mcp-session-id": id, accept: "text/event-stream" };
    const stream = await fetch(`${url}/mcp`, { headers, signal: AbortSignal.timeout(4_000) });
    expect(stream.status).toBe(200);
    expect(stream.headers.get("content-type")).toContain("text/event-stream");
    expect(await rawGet("/mcp", headers)).toBe(409);
    const streamBody = stream.text();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31 * 60_000);
    await vi.advanceTimersByTimeAsync(60_000);
    await streamBody;
    expect(await rawGet("/mcp", headers)).toBe(404);
  });

  it("keeps write and destructive confirmation local to each call across sessions", async () => {
    fake = await startFakeAdGuard([
      { method: "POST", path: "/control/rewrite/add", status: 200, body: {} },
      { method: "POST", path: "/control/querylog_clear", status: 200, body: {} },
      { method: "POST", path: "/control/parental/enable", status: 200, body: {} },
      { method: "POST", path: "/api/v1/sync", status: 200, body: {} },
      { method: "POST", path: "/api/v1/clear-logs", status: 200, body: {} },
    ]);
    const url = await start({ ADGUARD_PRIMARY_URL: fake.baseUrl, ADGUARDHOME_SYNC_URL: fake.baseUrl });
    const [a, b] = await Promise.all([connect(url), connect(url)]);
    expect(a.transport.sessionId).not.toBe(b.transport.sessionId);
    for (const [name, args, destructive] of [
      ["adguard_add_rewrite", { domain: "test.example.com", answer: "answer.example.com" }, false],
      ["adguard_clear_query_log", {}, true],
      ["adguard_toggle_parental", { enabled: true }, false],
      ["adguard_sync_run", {}, false],
      ["adguard_sync_clear_logs", {}, true],
    ] as const) {
      const [confirmed, unconfirmed] = await Promise.all([
        a.client.callTool({ name, arguments: { ...args, confirm: true, ...(destructive ? { destructive: true } : {}) } }),
        b.client.callTool({ name, arguments: { ...args, ...(destructive ? { confirm: true } : {}) } }),
      ]);
      expect(confirmed.isError).not.toBe(true);
      expect(unconfirmed.isError).toBe(true);
      expect((await a.client.callTool({ name, arguments: args })).isError).toBe(true);
    }
    expect(fake.requests.map((r) => r.path)).toEqual([
      "/control/rewrite/add", "/control/querylog_clear", "/control/parental/enable", "/api/v1/sync", "/api/v1/clear-logs",
    ]);
    expect(fake.requests.map((r) => r.body)).toEqual([
      JSON.stringify({ domain: "test.example.com", answer: "answer.example.com" }), "", "", "", "",
    ]);
    // Removing one session must leave the other's SDK connection usable.
    await a.transport.terminateSession();
    expect((await b.client.listTools()).tools.some((t) => t.name === "adguard_status")).toBe(true);
  });

  it("closes active sessions and the listener idempotently", async () => {
    const url = await start();
    await connect(url);
    await Promise.all([http!.close(), http!.close()]);
    await expect(fetch(`${url}/healthz`)).rejects.toThrow();
  });
});
