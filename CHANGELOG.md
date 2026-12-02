# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-12-02

### Breaking
- MCP tool results now include a second text block with an untrusted-data provenance notice. Read the payload from the first text block and check `structuredContent.truncated` before parsing it as JSON.
- CLI `--json` outputs a JSON truncation object in place of an oversized response. Check for the truncation metadata (`truncated: true`, `originalBytes`, and `maxBytes`) before reading payload fields. For paginated query logs, keep the same cursor and follow the retry hint.

### Added
- Read SafeBrowsing and parental filtering status with `adguard_get_filtering_toggles` or `adguardctrl filtering-toggles`. Change parental filtering with `adguard_toggle_parental` and explicit confirmation.
- Look up clients by exact IP address, CIDR, MAC address, or ClientID with `adguard_find_clients` or `adguardctrl clients find`.
- Page backward through query logs with MCP `older_than` or CLI `--older-than`. MCP returns `next_older_than` on full pages with a usable cursor. Human-readable CLI output prints the next flag or an end message. CLI JSON preserves the upstream response for pages within the output cap. Pagination is unavailable with combined client and domain filters.
- Pull request CI targeting `master` runs type checking, tests, and the build.

### Changed
- `tools/list` now includes annotations. Tier-1 reads declare `readOnlyHint: true`, and Tier-2 writes and Tier-3 destructive tools declare `destructiveHint: true`. Filter-list operations that fetch remote URLs declare `openWorldHint: true`. Tool registration checks that the annotation registry covers every tool.
- MCP tool results, including errors, are capped at 90,000 UTF-8 bytes. Oversized results carry a truncation marker and structured truncation metadata. CLI JSON puts the provenance notice on stderr. Human-readable CLI output labels upstream data, escapes terminal control characters, and applies an output cap.
- Streamable HTTP uses the shared server from `@lidless-labs/effect-operator-kit`, with exact route matching and idle expiry for open event streams.
- The npm publish job requires a version tag ref, including on manual dispatch.

### Fixed
- Combined query-log filters send the client term to AdGuard Home so client names and anonymized IPs can still match. The domain filter runs locally and supports case-insensitive substring, quoted exact, and IDN matching. A full over-fetch batch signals that more matches may exist.
- AdGuard Home and Sync requests reject redirects and enforce response size and time limits. Retries apply only to reads on transport errors, timeouts, or server errors.
- Updated runtime Hono and cross-spawn resolutions and pinned the development OpenClaw dependency to 2026.9.2.

## [0.3.2] - 2026-10-19

### Changed
- README rewritten to lead with what / why / how-it-differs, a centered title and one-liner, npm / license / MCP badges, and a Website link. Added a "What it does" overview with the verified 33-tool count (14 reads / 13 safe writes / 6 destructive), a copy-paste MCP client config, a "Why not just give the agent the AdGuard Home API?" section, and a "What adguard-mcp is not" boundaries section. Documentation IPs normalized to RFC 5737 (`192.0.2.x`).

### Added
- `ADGUARD_REQUEST_TIMEOUT_MS` env var to override per-request HTTP timeouts (default 30000ms; minimum 1000ms).
- Maintainer-health files: `SECURITY.md` (vulnerability reporting, the live-DNS-filter threat model, in/out-of-scope), `CONTRIBUTING.md` (support scope, the write-tier contract, how to add a tool), `CODE_OF_CONDUCT.md`, GitHub issue templates (`bug.yml`, `feature.yml`, `config.yml` with blank issues disabled and contact links), and a pull-request template with a no-PII / content-guard checkbox.

### Fixed
- OpenClaw plugin entry now points at the compiled `./dist/index.js`. The previous `./index.ts` entry was not in the published package, so OpenClaw and ClawHub could not load the plugin from npm.
- `@lidless-labs/effect-operator-kit` is bundled into `dist/` instead of installed from a git dependency, so installs no longer need to build it.
- The npm publish workflow and package metadata from the v0.3.1 release line are now on the default branch, and the publish job audits runtime dependencies only (`npm audit --omit=dev`).
- Refreshed the lockfile with `npm audit fix`; runtime dependencies audit clean.
