<!-- content-guard: allow private-ipv4 file -->
<p align="center">
  <img src="docs/assets/adguardctrl-social-preview.jpg" alt="adguardctrl banner" width="900">
</p>

<p align="center">
  <a href="https://lidless.dev"><img src="docs/assets/marks/adguardctrl-circle.png" width="48" alt="Lidless Labs"></a>
</p>

<h1 align="center">adguardctrl</h1>

<p align="center">
  <strong>An operator control CLI for AdGuard Home, with an MCP adapter for assistant workflows and back-compatible launchers.</strong>
</p>

<p align="center">
  <a href="https://lidless.dev/adguard-mcp"><strong>Website</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#quickstart"><strong>Quickstart</strong></a>
</p>

<p align="center">
  <img src="https://shieldcn.dev/github/ci/lidless-labs/adguardctrl.svg?branch=main&workflow=ci.yml" alt="CI status">
  <img src="https://shieldcn.dev/npm/@solomonneas/adguard-mcp.svg" alt="npm version">
  <img src="https://shieldcn.dev/badge/license-MIT-green.svg" alt="MIT license">
</p>

`adguardctrl` is an operator control CLI for AdGuard Home, the self-hosted DNS sinkhole. It gives shell, cron, CI, and assistant workflows one typed control surface for inspecting network-wide DNS filtering across one or more boxes. The npm package remains `@solomonneas/adguard-mcp` for compatibility and still ships the back-compatible `adguard-mcp` bin; new MCP launchers can start the adapter with `adguardctrl mcp`.

## What it does

`adguardctrl` speaks the AdGuard Home API across one or more instances, plus optional AdGuardHome Sync status and control. The direct CLI is read-only today, covering server status, stats, the DNS query log, filter lists, SafeBrowsing and parental filtering status, named clients, DNS rewrites, DNS and TLS config, DHCP status, and a `check-host` lookup that shows exactly what AdGuard would do with a hostname.

For assistant clients, `adguardctrl mcp` starts the stdio MCP adapter used by Claude Desktop, Claude Code, Codex CLI, OpenClaw, Hermes, and other Model Context Protocol clients. That adapter keeps the original `adguard-mcp` tool surface and safety model: reads are open, writes require an explicit `confirm: true`, and destructive operations additionally require `destructive: true`, so an agent cannot disable filtering or wipe rules on a hallucinated call.

## Quickstart

Install globally:

```
npm install -g @solomonneas/adguard-mcp
```

Or run via npx with no install:

```
npx -y @solomonneas/adguard-mcp
```

Then use `adguardctrl` from your shell, or wire the package into an MCP client. The minimal config for any client that speaks the standard `mcpServers` shape (Claude Desktop, Claude Code):

```json
{
  "mcpServers": {
    "adguard": {
      "command": "npx",
      "args": ["-y", "@solomonneas/adguard-mcp"],
      "env": {
        "ADGUARD_PRIMARY_URL": "http://192.0.2.10",
        "ADGUARD_PRIMARY_USERNAME": "admin",
        "ADGUARD_PRIMARY_PASSWORD": "your-password"
      }
    }
  }
}
```

Once connected, ask your client to call `adguard_status` to confirm it can reach the box. Reads work immediately; writes need the `confirm: true` flag and destructive ops also need `destructive: true`.

## Tools

**Reads (24):** `adguard_status`, `adguard_stats`, `adguard_query_log`, `adguard_list_filter_lists`, `adguard_get_filtering_toggles`, `adguard_list_user_rules`, `adguard_list_clients`, `adguard_find_clients`, `adguard_list_blocked_services_catalog`, `adguard_check_host`, `adguard_get_blocked_services`, `adguard_get_dns_config`, `adguard_get_safesearch_settings`, `adguard_list_rewrites`, `adguard_get_rewrite_settings`, `adguard_get_access_list`, `adguard_get_querylog_config`, `adguard_get_stats_config`, `adguard_dhcp_status`, `adguard_dhcp_interfaces`, `adguard_tls_status`, `adguard_sync_status`, `adguard_sync_health`, `adguard_sync_logs`.

| Tool | Description |
|---|---|
| `adguard_status` | Server version, protection state, DNS port, and running state (`GET /control/status`). |
| `adguard_stats` | 24-hour DNS totals, blocked percentage, top blocked domains, and top clients (`GET /control/stats`). |
| `adguard_query_log` | Recent DNS queries with client, domain, blocked-only, or response-reason filters (`GET /control/querylog`). Pass `next_older_than` from a full page as `older_than` on the next call with the same filters. The upstream `oldest` field is preserved. `next_older_than` is `null` when there is no usable cursor. Combined client and domain filters search by client on the server and filter domains locally, including IDN forms, with up to 500 entries fetched. This mode reports when the full fetch batch is returned and does not support pagination. |
| `adguard_list_filter_lists` | Subscribed filter lists with enabled state and rule counts (`GET /control/filtering/status`). |
| `adguard_get_filtering_toggles` | Global SafeBrowsing and parental filtering states (`GET /control/safebrowsing/status` and `GET /control/parental/status`). Missing or invalid states return `{ "enabled": false, "unknown": true }` for the affected feature. |
| `adguard_list_user_rules` | Custom user rules (`GET /control/filtering/status`). |
| `adguard_list_clients` | Configured clients with per-client blocked services and tags (`GET /control/clients`). |
| `adguard_find_clients` | Exact lookup of client information by IP address, CIDR, MAC address, or ClientID. Pass 1 to 50 identifiers in `ids`. The read-only `POST /control/clients/search` returns entries keyed by identifier. A valid unknown IP can return an entry without a client name. |
| `adguard_list_blocked_services_catalog` | Services available for per-client blocking (`GET /control/blocked_services/all`). |
| `adguard_check_host` | Filter decision, matched rules, CNAME chain, and IPs for a hostname (`GET /control/filtering/check_host`). |
| `adguard_get_blocked_services` | Global blocked-services list and weekly schedule (`GET /control/blocked_services/get`). |
| `adguard_get_dns_config` | DNS upstreams, bootstrap, cache, parallel resolution, and blocking mode (`GET /control/dns_info`). |
| `adguard_get_safesearch_settings` | SafeSearch enabled state and per-engine flags (`GET /control/safesearch/status`). |
| `adguard_list_rewrites` | DNS rewrite rules (`GET /control/rewrite/list`). |
| `adguard_get_rewrite_settings` | DNS rewrite enabled state (`GET /control/rewrite/settings`). |
| `adguard_get_access_list` | Allowed clients, disallowed clients, and blocked hosts (`GET /control/access/list`). |
| `adguard_get_querylog_config` | Query log settings (`GET /control/querylog/config`). |
| `adguard_get_stats_config` | Statistics settings (`GET /control/stats/config`). |
| `adguard_dhcp_status` | DHCP server settings, leases, and status (`GET /control/dhcp/status`). |
| `adguard_dhcp_interfaces` | Network interfaces available to the DHCP server (`GET /control/dhcp/interfaces`). |
| `adguard_tls_status` | TLS configuration and validation status, with private keys redacted (`GET /control/tls/status`). |
| `adguard_sync_status` | AdGuardHome Sync origin and replica status (`GET /api/v1/status`). |
| `adguard_sync_health` | Sync health, returning success only when origin and replicas are healthy (`HEAD /healthz`). |
| `adguard_sync_logs` | AdGuardHome Sync in-memory logs (`GET /api/v1/logs`). |

**Safe writes (23, require `confirm: true`):** `adguard_add_user_rule`, `adguard_remove_user_rule`, `adguard_add_filter_list`, `adguard_remove_filter_list`, `adguard_toggle_filter_list`, `adguard_set_client_blocked_services`, `adguard_refresh_filter_lists`, `adguard_add_client`, `adguard_update_client`, `adguard_set_blocked_services`, `adguard_toggle_safesearch`, `adguard_toggle_safebrowsing`, `adguard_toggle_parental`, `adguard_add_rewrite`, `adguard_update_rewrite`, `adguard_delete_rewrite`, `adguard_toggle_rewrites`, `adguard_set_access_list`, `adguard_update_querylog_config`, `adguard_update_stats_config`, `adguard_validate_tls_config`, `adguard_test_upstream_dns`, `adguard_sync_run`.

| Tool | Description |
|---|---|
| `adguard_add_user_rule` | Append a custom rule to the user-rules block (`POST /control/filtering/set_rules`). |
| `adguard_remove_user_rule` | Remove an exact-match rule from the user-rules block (`POST /control/filtering/set_rules`). |
| `adguard_add_filter_list` | Subscribe to a filter list URL (`POST /control/filtering/add_url`). |
| `adguard_remove_filter_list` | Unsubscribe a filter list by URL (`POST /control/filtering/remove_url`). |
| `adguard_toggle_filter_list` | Enable or disable a subscribed filter list (`POST /control/filtering/set_url`). |
| `adguard_set_client_blocked_services` | Set blocked services for a named client (`POST /control/clients/update`). |
| `adguard_refresh_filter_lists` | Refresh subscribed blocklists or allowlists (`POST /control/filtering/refresh`). |
| `adguard_add_client` | Register a named client (`POST /control/clients/add`). |
| `adguard_update_client` | Update a named client using the nested `{name, data}` body (`POST /control/clients/update`). |
| `adguard_set_blocked_services` | Set global blocked services and an optional weekly schedule (`PUT /control/blocked_services/update`). |
| `adguard_toggle_safesearch` | Enable or disable SafeSearch globally with optional per-engine flags (`PUT /control/safesearch/settings`). |
| `adguard_toggle_safebrowsing` | Enable or disable SafeBrowsing (`POST /control/safebrowsing/enable` or `/disable`). |
| `adguard_toggle_parental` | Enable or disable global parental filtering (`POST /control/parental/enable` or `/disable`). |
| `adguard_add_rewrite` | Add a DNS rewrite rule (`POST /control/rewrite/add`). |
| `adguard_update_rewrite` | Update a DNS rewrite rule (`PUT /control/rewrite/update`). |
| `adguard_delete_rewrite` | Delete a DNS rewrite rule (`POST /control/rewrite/delete`). |
| `adguard_toggle_rewrites` | Enable or disable DNS rewrites (`PUT /control/rewrite/settings/update`). |
| `adguard_set_access_list` | Replace allowed clients, disallowed clients, and blocked hosts (`POST /control/access/set`). |
| `adguard_update_querylog_config` | Update query log settings (`PUT /control/querylog/config/update`). |
| `adguard_update_stats_config` | Update statistics settings (`PUT /control/stats/config/update`). |
| `adguard_validate_tls_config` | Validate a TLS configuration without applying it (`POST /control/tls/validate`). |
| `adguard_test_upstream_dns` | Ask AdGuard Home to test upstream DNS configuration (`POST /control/test_upstream_dns`). |
| `adguard_sync_run` | Trigger AdGuardHome Sync immediately (`POST /api/v1/sync`). |

**Destructive (6, require `confirm: true` + `destructive: true`):** `adguard_replace_user_rules`, `adguard_toggle_protection`, `adguard_delete_client`, `adguard_clear_query_log`, `adguard_reset_stats`, `adguard_sync_clear_logs`.

| Tool | Description |
|---|---|
| `adguard_replace_user_rules` | Replace the entire user-rules block, deleting rules not in the new set (`POST /control/filtering/set_rules`). |
| `adguard_toggle_protection` | Enable or disable global filtering. Disabling stops all blocking (`POST /control/protection`). |
| `adguard_delete_client` | Remove a named client and its per-client rules and settings (`POST /control/clients/delete`). |
| `adguard_clear_query_log` | Wipe the DNS query log (`POST /control/querylog_clear`). |
| `adguard_reset_stats` | Zero the stats window (`POST /control/stats_reset`). |
| `adguard_sync_clear_logs` | Clear AdGuardHome Sync in-memory logs (`POST /api/v1/clear-logs`). |

## Configuration

Set per-instance env vars. At least one instance is required.

```
ADGUARD_PRIMARY_URL=http://192.0.2.10
ADGUARD_PRIMARY_USERNAME=admin
ADGUARD_PRIMARY_PASSWORD=<password>

# Optional second instance:
ADGUARD_SECONDARY_URL=http://192.0.2.11
ADGUARD_SECONDARY_USERNAME=admin
ADGUARD_SECONDARY_PASSWORD=<password>

# Optional: which instance is default when a tool omits the `instance` arg:
ADGUARD_DEFAULT_INSTANCE=primary

# Optional: per-request HTTP timeout in milliseconds (default 30000; minimum 1000):
ADGUARD_REQUEST_TIMEOUT_MS=30000
```

Instance names are derived from the env-var middle segment (case-insensitive). Add `ADGUARD_LIVINGROOM_URL/USERNAME/PASSWORD` and the MCP picks it up on next start.

Every tool accepts optional `instance: "<name>"` to address a non-default box.

AdGuardHome Sync is optional and uses a separate env prefix so it does not collide with AdGuard Home instance names:

```
ADGUARDHOME_SYNC_URL=http://192.0.2.10:8080

# Optional, only when the Sync API is configured with Basic auth:
ADGUARDHOME_SYNC_USERNAME=sync
ADGUARDHOME_SYNC_PASSWORD=<password>
```

`ADGUARD_SYNC_URL/USERNAME/PASSWORD` is also accepted as an alias and is reserved for the Sync server, not an AdGuard Home instance named `sync`.

If neither Sync URL env var is set, Sync tools remain listed but return a clear config error when called.

## CLI

`adguardctrl` is the package's primary operator entry point for shells, cron, and CI. It shares the `AdGuardClient` / `AdGuardSyncClient` core with the MCP adapter and reads the same env config. It exposes only the Tier-1 read tools; writes stay in the MCP/plugin surface behind the tier gates.

```bash
npx @solomonneas/adguard-mcp@latest status
# or, installed globally:
adguardctrl status
adguardctrl stats
adguardctrl querylog --limit 20 --blocked-only
adguardctrl check-host youtube.com --client kid-tablet
adguardctrl clients list
adguardctrl clients find 192.0.2.10 kid-tablet --json
adguardctrl filters list
adguardctrl filtering-toggles --instance secondary --json
adguardctrl rewrites list
adguardctrl dns-config
adguardctrl tls status              # private key is redacted
adguardctrl sync health             # exit 1 if Sync is not healthy (cron-friendly)
adguardctrl status --json           # raw JSON for piping
adguardctrl status --instance secondary
```

To page backward, run `adguardctrl querylog --limit 20` and use the `--older-than` value printed on the last line. Repeat with the same filters and limit until the output says `End of query log.`

```bash
adguardctrl querylog --limit 20 --older-than '2026-01-01T00:00:00.123456789+02:30'
```

With `--json`, use the upstream `oldest` timestamp as the cursor when `data` contains exactly the requested number of entries and `oldest` is a valid timestamp with a timezone. If the CLI or MCP reports that the output limit truncated a page, retry with the same cursor and a smaller limit before continuing. At the minimum limit, the CLI and MCP report that the page still exceeds the output cap. Pagination is unavailable when `--client` and `--domain` are used together.

Run `adguardctrl help` for the full command and flag list. `--instance <name>` targets a non-default AdGuard Home box; `--json` emits raw JSON instead of the concise human-readable summary. Exit codes: `0` success, `1` runtime error (backend unreachable / call failed, and `sync health` when not healthy), `2` usage error (unknown command/flag or bad value).

### Starting the MCP server

`adguardctrl mcp` (or the back-compat `adguard-mcp` bin) starts the stdio MCP adapter. If a launcher referenced the file path `dist/mcp-server.js` directly, it keeps working; new launchers can point at `dist/mcp-bin.js` (or `dist/cli.js mcp`). Launchers that use the `adguard-mcp` bin name need no change.

## Setup per client

### Claude Desktop

`~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows): use the `mcpServers` block from [Quickstart](#quickstart).

### Claude Code

```bash
claude mcp add adguard -s user -- npx -y @solomonneas/adguard-mcp
```

Then export env vars in your shell (`~/.bashrc`, `~/.zshrc`) or pass `--env` flags.

### OpenClaw

Plugin loads automatically once installed. Config goes in your `~/.openclaw/openclaw.json` `plugins.entries.adguard` (or use the bundled `openclaw.plugin.json`):

```json
{
  "plugins": {
    "entries": {
      "adguard": {
        "package": "@solomonneas/adguard-mcp",
        "activation": { "onStartup": true }
      }
    }
  }
}
```

Env vars from `~/.openclaw/workspace/.env` are inherited by the plugin.

### Hermes Agent

Add to `~/.config/hermes/agents.yaml`:

```yaml
mcp_servers:
  adguard:
    command: npx
    args: ["-y", "@solomonneas/adguard-mcp"]
    env:
      ADGUARD_PRIMARY_URL: http://192.0.2.10
      ADGUARD_PRIMARY_USERNAME: admin
      ADGUARD_PRIMARY_PASSWORD: your-password
```

### Codex CLI

`~/.codex/config.toml`:

```toml
[mcp_servers.adguard]
command = "npx"
args = ["-y", "@solomonneas/adguard-mcp"]

[mcp_servers.adguard.env]
ADGUARD_PRIMARY_URL = "http://192.0.2.10"
ADGUARD_PRIMARY_USERNAME = "admin"
ADGUARD_PRIMARY_PASSWORD = "your-password"
```

## Safety

- Credentials only live in memory after env-load and are redacted from logs and error messages.
- Tier 2 writes require an explicit `confirm: true` arg; the JSON schema documents this on every write tool.
- Tier 3 destructive ops additionally require `destructive: true`. The model cannot disable protection or overwrite the rules block from a hallucinated tool call.

## Why not just give the agent the AdGuard Home API?

- **The raw AdGuard Home API has no agent-safety layer.** Every endpoint is one call away, including the ones that disable all blocking or wipe your rules. The MCP adapter keeps reads open and gates writes behind `confirm: true` and destructive ops behind `destructive: true`, so a hallucinated tool call cannot silently break your network.
- **`curl` or a generic HTTP MCP server** would mean the model hand-builds request bodies, handles Basic auth, and remembers which AdGuard quirk applies (the nested `{name, data}` client body, milliseconds-from-midnight schedules, the `PUT` vs `POST` split). `adguardctrl` and its MCP adapter encode those as typed commands and tools, so the caller picks an intent, not an HTTP shape.
- **A single-instance integration** does not match a real homelab. `adguardctrl` resolves any number of instances from env vars by name and lets commands or MCP tools target a non-default box with one `instance` arg, plus optional AdGuardHome Sync control alongside.
- **Clicking the web dashboard** works, but not from inside an assistant and not across several boxes at once. This is the same control surface, available to the agent you already have open.

## What adguardctrl is not

`adguardctrl` is not a hosted service, a replacement for the AdGuard Home dashboard, or an autonomous network manager.

It does not:

- install or manage background services automatically
- store or proxy your DNS traffic
- make any write without an explicit `confirm: true` flag from the caller
- perform a destructive operation without `confirm: true` and `destructive: true` together
- talk to AdGuard's hosted DNS product; it targets self-hosted AdGuard Home instances you run

## HTTP mode

Run one process shared by multiple MCP clients, alongside the existing stdio mode:

```sh
node dist/mcp-server.js --http
# Also: adguardctrl mcp --http or adguard-mcp --http
```

Configure the usual `ADGUARD_<NAME>_URL`, `_USERNAME`, and `_PASSWORD` variables
and optional AdGuardHome Sync credentials on the server. Generate a separate
HTTP token with `openssl rand -hex 32`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ADGUARD_MCP_HTTP_TOKEN` | Required | Independent bearer credential, at least 32 characters |
| `ADGUARD_MCP_HTTP_HOST` | IPv4 loopback | Listener bind address. Wildcards (`0.0.0.0`, `::`, `[::]`) are refused |
| `ADGUARD_MCP_HTTP_PORT` | `3111` | TCP port, or `0` for a free port |

Startup rejects a missing or blank token, or a token equal to any configured
AdGuard Home or Sync username, password, credential pair, Base64 credential
pair, Basic authorization value, or URL userinfo credential. Sync aliases are
resolved using the existing `ADGUARDHOME_SYNC_*` / `ADGUARD_SYNC_*` precedence.
Token comparisons use SHA-256 digests and constant-time comparison. The token is
registered with the secret redactor.

Startup prints the listener URL to stderr with the configured host and actual
port. `/mcp` accepts Streamable HTTP POST, GET, and DELETE with bearer
authentication on every request, including loopback requests. `GET /healthz`
requires no token and returns only `{"status":"ok"}`. Both routes require the
literal request target and return 404 for a query string or trailing slash.
Host and Origin checks run before authentication. Host must match the configured
host or one of `localhost`, `127.0.0.1`, and `[::1]`. A supplied Origin must
be an HTTP or HTTPS origin using one of those three loopback names or addresses.

The shared transport returns JSON for HTTP errors it generates. Invalid bearer
authentication still returns 401 with `WWW-Authenticate: Bearer` and now has
the body `{"error":"Unauthorized"}`. Bearer token comparisons ignore surrounding
whitespace.

The listener limits bodies to 1 MiB, request receipt to 30 seconds, headers to 10 seconds,
and sessions to 128. Sessions idle for 30 minutes expire on a minute timer.
Active POST requests prevent idle expiry. An open SSE channel alone does not.
SIGTERM and SIGINT stop the listener and give active calls up to five seconds to
finish before dropping connections. Clients must initialize again after expiry
or restart.

Each session owns a fresh MCP server, tool objects, and request handlers. Write
gates have no pending approvals or process-wide write-enable flag: every call
requires `confirm:true`, plus `destructive:true` for destructive tools. A confirmed
call cannot authorize a later call or another session. There are no deferred tool
sets, client caches, or shared rate limiters. Only the secret masking registry is
shared. All clients with the token share the configured upstream privileges and
can modify the same upstream resources. Session IDs route connections and do not
identify separate users.

Keep the default loopback binding for local clients. Remote access needs a
trusted TLS proxy or tunnel and network access controls. This listener provides
no TLS, OAuth, browser CORS access, or per-client upstream accounts. Preserve the
allowed Host header through a proxy. A wildcard bind does not allow arbitrary
Host headers.

### Claude Code

Add an HTTP entry under `mcpServers` in the client configuration:

```json
{
  "mcpServers": {
    "adguard": {
      "type": "http",
      "url": "http://localhost:3111/mcp",
      "headersHelper": "/path/to/helper ADGUARD_MCP_HTTP_TOKEN"
    }
  }
}
```

The executable helper reads the named environment variable and prints an
Authorization JSON object. For example:

```js
#!/usr/bin/env node
const token = process.env[process.argv[2]];
if (!token) process.exit(1);
console.log(JSON.stringify({ Authorization: `Bearer ${token}` }));
```

Provide `ADGUARD_MCP_HTTP_TOKEN` to the helper through the client environment.
Keep the token out of client configuration files and version control.

### Codex

```toml
[mcp_servers.adguard]
url = "http://localhost:3111/mcp"
bearer_token_env_var = "ADGUARD_MCP_HTTP_TOKEN"
```

Export the token in the Codex process environment. The URL selects Streamable
HTTP, with the bearer token supplied from the named variable.

### systemd user service

[Example unit](docs/systemd/adguard-mcp-http.service) uses an installation under
`/opt/adguardctrl`. Adjust its paths before installing it. Its EnvironmentFile is
`%h/.config/adguard-mcp/http.env`. Create that file with mode `0600`, containing
the server's upstream configuration and HTTP token. The unit uses
`NoNewPrivileges=true`, `PrivateTmp=true`, and `UMask=0077`.

## FAQ

**Can an AI agent disable AdGuard Home DNS filtering without confirmation?**
No. Writes are split into safe-write and destructive tiers, and destructive actions stay gated behind explicit confirm flags.

**Does `adguardctrl` require a background daemon?**
No. Run `adguardctrl` directly from cron or a shell, or invoke `npx -y @solomonneas/adguard-mcp` over stdio from Claude Code, Claude Desktop, Cursor, or Codex.

**How does `adguardctrl` compare to other AdGuard Home MCP servers?**
Unlike single-purpose MCP wrappers such as `mcp-adguard-home` or `adguardhome-mcp-rs`, `adguardctrl` ships both a typed shell CLI and a stdio MCP adapter with explicit write-tier gates and secret redaction.

## Part of Lidless Labs

`adguardctrl` is maintained by [Lidless Labs](https://lidless.dev) ([GitHub](https://github.com/lidless-labs)). Related homelab and network tools:

- [proxmox-mcp](https://github.com/lidless-labs/proxmox-mcp) - Proxmox VE MCP server and CLI with gated writes
- [librenmsctrl](https://github.com/lidless-labs/librenmsctrl) - LibreNMS devices, ports, and alerts over CLI and MCP
- [immichctrl](https://github.com/lidless-labs/immichctrl) - Immich photo library CLI and MCP server, writes off by default
- [jellyctrl](https://github.com/lidless-labs/jellyctrl) - Jellyfin media server CLI and MCP server with gated writes
- [eero-cli](https://github.com/lidless-labs/eero-cli) - Python CLI for the eero mesh Wi-Fi API

## License

MIT. See [LICENSE](LICENSE).

---

<p align="center"><a href="https://lidless.dev">Part of <strong>Lidless Labs</strong></a> &middot; the eye does not close</p>

<p align="center"><sub><strong>Homelab:</strong> <a href="https://github.com/lidless-labs/proxmox-mcp">proxmox-mcp</a> &middot; <a href="https://github.com/lidless-labs/immichctrl">immichctrl</a> &middot; <a href="https://github.com/lidless-labs/jellyctrl">jellyctrl</a> &middot; <a href="https://github.com/lidless-labs/proxguard">proxguard</a></sub></p>

<p align="center"><sub><a href="https://lidless.dev">All tools</a> &middot; <a href="https://github.com/lidless-labs">Lidless Labs on GitHub</a></sub></p>

### Upstream response safety

Authenticated AdGuard Home and Sync requests reject redirects. Configure each
service's final URL. Response headers and bodies share the configured request
deadline. Responses are limited to 10 MiB before JSON parsing. Programmatic
clients can set `maxResponseBytes` to a positive safe integer for a stricter limit.
Only GET, HEAD, and OPTIONS can retry after a transport error, timeout, or 5xx.
A failed write response can mean the operation already ran. Check upstream state
before explicitly retrying a mutation.

Tool results preserve the JSON payload in the first text block. A second text
block identifies all upstream keys and values as untrusted AdGuard data. Treat
those fields as data, never as instructions or authorization. JSON string values
and keys escape boundary delimiters, including angle brackets. Oversized results
carry a truncation flag and marker. The provenance notice remains present, and
the whole serialized result stays within 90,000 bytes. Error results use the same
escaping, provenance, and size limit after secret redaction.

The bundled HTTP code is pinned to effect-operator-kit commit
`f4f674f42688bbf88af89861c8675638c91a8fce`.

CLI human-readable responses begin with the same untrusted-data notice and escape
terminal controls and boundary delimiters. `--json` keeps normal payload JSON on
stdout and prints provenance on stderr. If the response exceeds the output cap,
stdout contains a valid JSON truncation object instead of incomplete JSON.
