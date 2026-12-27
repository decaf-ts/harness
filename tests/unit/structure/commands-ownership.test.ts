/**
 * The custom commands belong to `plugins/commands`: the core keeps the dispatcher and reads them through
 * `commandSource.ts`, and what the plugin writes again, because it cannot import the core, stays equal.
 */
import "reflect-metadata";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Model } from "@decaf-ts/decorator-validation";
import { COMMAND_HOST, COMMAND_SOURCE } from "../../../plugins/commands/src/backend/contracts";
import { CustomCommandRecord } from "../../../plugins/commands/src/backend/models/CustomCommandRecord";
import { COMMAND_NAME_PATTERN } from "../../../plugins/commands/src/shared/names";
import { DEFAULT_ENABLED_PLUGINS, harnessHomePath, LOCKED_PLUGINS } from "../../../src/backend/core/config";
import { ContributionRegistry } from "../../../src/backend/plugins/contributions/ContributionRegistry";
import { COMMAND_HOST_SERVICE, COMMAND_SOURCE_SERVICE, commandHost } from "../../../src/backend/server/services/commandSource";
import { COMMAND_NAME_PATTERN as CORE_PATTERN } from "../../../src/shared/commands/parse-command";
import { describe, it, expect } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const files = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".ts") && !/node_modules|\.angular/.test(file))
    .map((file) => `${folder}/${file}`);

describe("the custom commands plugin", () => {
  it("agrees with the core on the service keys, the name rule and the folder", () => {
    expect([COMMAND_HOST, COMMAND_SOURCE]).toEqual([COMMAND_HOST_SERVICE, COMMAND_SOURCE_SERVICE]);
    expect(String(COMMAND_NAME_PATTERN)).toBe(String(CORE_PATTERN));
    expect(commandHost(new ContributionRegistry()).folder).toBe(harnessHomePath("commands"));
  });

  it("keeps the table and the fields of the rows already saved", () => {
    expect(Model.tableName(CustomCommandRecord)).toBe("harness_custom_commands");
    expect(CustomCommandRecord.name).toBe("CustomCommandRecord");
    expect(Object.keys(new CustomCommandRecord()).sort()).toEqual(
      ["contentHash", "createdAt", "enabled", "id", "name", "origin", "path", "scope", "updatedAt", "workspaceId"]
    );
  });

  it("is on by default and can be turned off", () => {
    expect(DEFAULT_ENABLED_PLUGINS).toContain("@decaf-ts/harness-commands");
    expect(LOCKED_PLUGINS).not.toContain("@decaf-ts/harness-commands");
  });

  it("left nothing in the core, which does not import it", () => {
    for (const path of [
      "src/shared/commands/custom",
      "src/backend/core/commands",
      "plugins/core/src/ui/preferences/harness-commands-settings",
    ]) expect({ path, exists: existsSync(join(ROOT, path)) }).toEqual({ path, exists: false });
    const core = ["src/shared", "src/backend", "plugins/core/src/ui"].flatMap(files).filter((file) => !file.endsWith(".spec.ts"));
    expect(core.length).toBeGreaterThan(100);
    expect(
      core.filter((file) => /plugins\/commands\/src|from "@decaf-ts\/harness-commands/.test(readFileSync(join(ROOT, file), "utf8")))
    ).toEqual([]);
  });

  it("imports the core by value nowhere in what the server loads", () => {
    const server = ["plugins/commands/src/backend", "plugins/commands/src/shared"].flatMap(files);
    expect(server.length).toBeGreaterThan(8);
    expect(server.filter((file) => /from "@decaf-ts\/harness(\/|")/.test(readFileSync(join(ROOT, file), "utf8")))).toEqual([]);
  });
});
