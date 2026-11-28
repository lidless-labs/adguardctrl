import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AdGuardClient } from "../src/adguard-client.ts";
import { AdGuardSyncClient } from "../src/adguard-sync-client.ts";
import { buildAllTools } from "../src/tools/index.ts";

const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const toolFactories = () => new AdGuardClient({ url: "http://192.0.2.1", username: "u", password: "p" });
const syncFactories = () => new AdGuardSyncClient({ url: "http://192.0.2.2" });
const tools = buildAllTools(toolFactories, syncFactories);

type Tier = "Reads" | "Safe writes" | "Destructive";
const tierHeadings: Tier[] = ["Reads", "Safe writes", "Destructive"];

function getTier(name: string): Tier {
  const source = readFileSync(new URL(`../src/tools/${name}.ts`, import.meta.url), "utf8");
  if (source.includes("assertDestructive")) return "Destructive";
  if (source.includes("assertConfirmedWrite")) return "Safe writes";
  return "Reads";
}

function parseTierSection(tier: Tier) {
  const heading = new RegExp(`\\*\\*${tier} \\((\\d+)[^)]*\\):\\*\\* ([^\\n]+)`);
  const match = readme.match(heading);
  expect(match, `README is missing the ${tier} heading`).not.toBeNull();
  const start = match!.index!;
  const nextHeading = tierHeadings
    .filter((candidate) => candidate !== tier)
    .map((candidate) => readme.indexOf(`**${candidate} (`))
    .filter((index) => index > start)
    .sort((a, b) => a - b)[0] ?? readme.indexOf("## Configuration", start);
  const section = readme.slice(start, nextHeading);
  const names = [...match![2].matchAll(/`(adguard_[a-z0-9_]+)`/g)].map((entry) => entry[1]);
  const rows = [...section.matchAll(/^\| `(adguard_[a-z0-9_]+)` \|/gm)].map((entry) => entry[1]);
  return { count: Number(match![1]), names, rows };
}

describe("README tool documentation", () => {
  it("lists every registered tool once in its source-derived tier and table", () => {
    const expected = new Map(tools.map((tool) => [tool.name, getTier(tool.name)]));
    const listed = new Map<string, Tier>();
    const documented = new Map<string, Tier>();

    for (const tier of tierHeadings) {
      const section = parseTierSection(tier);
      expect(section.count, `${tier} heading count`).toBe(section.names.length);
      for (const name of section.names) {
        expect(listed.has(name), `${name} appears more than once in tier lists`).toBe(false);
        listed.set(name, tier);
      }
      for (const name of section.rows) {
        expect(documented.has(name), `${name} appears more than once in README tables`).toBe(false);
        documented.set(name, tier);
      }
    }

    expect([...listed.keys()].sort()).toEqual([...expected.keys()].sort());
    expect([...documented.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const [name, tier] of expected) {
      expect(listed.get(name), `${name} tier list`).toBe(tier);
      expect(documented.get(name), `${name} table`).toBe(tier);
    }
  });
});
