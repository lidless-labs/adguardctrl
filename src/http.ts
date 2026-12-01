import {
  createStreamableHttpServer,
  runStreamableHttpServer,
  type StreamableHttpOptions,
} from "@lidless-labs/effect-operator-kit/streamable-http";
import { createMcpServer } from "./server.ts";
import { resolveInstances, resolveSyncConfig } from "./config.ts";
import { registerHttpToken } from "./security.ts";

export interface HttpServerHandle {
  host: string;
  port: number;
  close(): Promise<void>;
}

function httpOptions(): StreamableHttpOptions {
  // Snapshot configuration once. Sessions cannot change another session's config.
  const env = { ...process.env };
  const rawToken = env.ADGUARD_MCP_HTTP_TOKEN;
  if (!rawToken?.trim()) throw new Error("ADGUARD_MCP_HTTP_TOKEN is required and must not be blank");
  const cfg = resolveInstances(env);
  const syncCfg = resolveSyncConfig(env);
  const token = registerHttpToken(rawToken, [...Object.values(cfg.instances), ...(syncCfg ? [syncCfg] : [])]);
  const host = env.ADGUARD_MCP_HTTP_HOST ?? "127.0.0.1";
  if (!host.trim() || host.includes("/") || host.includes("@")) {
    throw new Error("ADGUARD_MCP_HTTP_HOST must be a host name or address");
  }
  if (["0.0.0.0", "::", "[::]"].includes(host.trim())) {
    throw new Error("ADGUARD_MCP_HTTP_HOST must be a specific address, not a wildcard; bind the interface clients will use");
  }
  const portValue = env.ADGUARD_MCP_HTTP_PORT ?? "3111";
  if (!/^\d+$/.test(portValue) || Number(portValue) > 65535) {
    throw new Error("ADGUARD_MCP_HTTP_PORT must be an integer from 0 to 65535");
  }
  const port = Number(portValue);
  return {
    name: "adguard-mcp",
    token,
    host,
    port,
    requestMatching: "exact",
    expireIdleSessionsWithOpenStreams: true,
    createServer: () => createMcpServer(env),
  };
}

export async function createHttpServer(): Promise<HttpServerHandle> {
  return createStreamableHttpServer(httpOptions());
}

export async function startHttpServer(): Promise<void> {
  await runStreamableHttpServer(httpOptions());
}
