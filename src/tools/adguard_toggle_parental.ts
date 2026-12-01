import { Type } from "@sinclair/typebox";
import { assertConfirmedWrite } from "../gates.ts";
import type { ClientFactory } from "./_util.ts";
import { InstanceArg, jsonToolResult } from "./_util.ts";

const Schema = Type.Object({
  instance: InstanceArg,
  enabled: Type.Boolean({ description: "Target parental filtering state." }),
  confirm: Type.Boolean({ description: "Must be true. Tier-2 safe-write gate." }),
}, { additionalProperties: false });

const NAME = "adguard_toggle_parental";

export function createAdguardToggleParentalTool(getClient: ClientFactory) {
  return {
    name: NAME,
    label: "adguard: toggle parental filtering",
    description: "Enable or disable global parental filtering via POST /control/parental/enable or /disable. Tier-2 write requires confirm:true.",
    parameters: Schema,
    execute: async (_id: string, raw: Record<string, unknown>) => {
      assertConfirmedWrite(raw, NAME);
      const { enabled } = raw;
      if (typeof enabled !== "boolean") throw new TypeError("enabled must be a boolean");

      const client = getClient(raw.instance as string | undefined);
      const path = enabled ? "/control/parental/enable" : "/control/parental/disable";
      await client.post(path, undefined);
      return jsonToolResult({ set: true, enabled });
    },
  };
}
