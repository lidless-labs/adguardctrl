import { describe, it, expect, vi } from "vitest";
import { assertConfirmedWrite, assertDestructive, WriteGateError } from "../src/gates.ts";
import { buildAllTools } from "../src/tools/index.ts";

describe("assertConfirmedWrite", () => {
  it("passes when confirm is true", () => {
    expect(() => assertConfirmedWrite({ confirm: true }, "adguard_add_user_rule")).not.toThrow();
  });
  it("throws when confirm is missing", () => {
    expect(() => assertConfirmedWrite({}, "adguard_add_user_rule")).toThrow(WriteGateError);
  });
  it("throws when confirm is false", () => {
    expect(() => assertConfirmedWrite({ confirm: false }, "adguard_add_user_rule")).toThrow(WriteGateError);
  });
  it("error message names the tool", () => {
    try { assertConfirmedWrite({}, "adguard_add_user_rule"); }
    catch (e) { expect((e as Error).message).toContain("adguard_add_user_rule"); }
  });
});

describe("assertDestructive", () => {
  it("passes when both confirm and destructive are true", () => {
    expect(() => assertDestructive({ confirm: true, destructive: true }, "adguard_replace_user_rules")).not.toThrow();
  });
  it("throws when destructive is missing", () => {
    expect(() => assertDestructive({ confirm: true }, "adguard_replace_user_rules")).toThrow(WriteGateError);
  });
  it("throws when confirm is missing", () => {
    expect(() => assertDestructive({ destructive: true }, "adguard_replace_user_rules")).toThrow(WriteGateError);
  });
});

describe("adguard_toggle_parental runtime gate", () => {
  it.each([
    [{ enabled: true }, WriteGateError],
    [{ confirm: false, enabled: false }, WriteGateError],
    [{ confirm: "true", enabled: true }, WriteGateError],
    [{ confirm: true }, TypeError],
    [{ confirm: true, enabled: "false" }, TypeError],
    [{ confirm: true, enabled: null }, TypeError],
    [{ confirm: true, enabled: 0 }, TypeError],
  ] as const)("rejects %j before client creation", async (args, error) => {
    const getClient = vi.fn(() => { throw new Error("Unexpected client creation"); });
    const tool = buildAllTools(getClient, getClient).find((entry) => entry.name === "adguard_toggle_parental");
    expect(tool).toBeDefined();
    await expect(tool!.execute("id", args)).rejects.toBeInstanceOf(error);
    expect(getClient).not.toHaveBeenCalled();
  });
});
