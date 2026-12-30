import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { McpServerConfig, Settings } from "@anthropic-ai/claude-agent-sdk";
import { ACCOUNT_VARIABLES } from "./environment";

/** Settings that choose a login, or say how to get one. */
const LOGIN_SETTINGS = [
  "apiKeyHelper",
  "awsAuthRefresh",
  "awsCredentialExport",
  "gcpAuthRefresh",
  "forceLoginMethod",
  "forceLoginOrgUUID",
];

/** The object a JSON file holds; `undefined` when there is none to read. */
async function json(file: string): Promise<Record<string, unknown> | undefined> {
  try {
    const value = JSON.parse(await readFile(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @description The settings and MCP servers of the computer, without what chooses a login
 * @summary For a profile with a folder of its own whose CLI is not isolated: `CLAUDE_CONFIG_DIR`
 * then points at a folder that has none of them. They are read at each start and given in the
 * options; nothing is written to the folder, and nothing else of the files is read.
 * @param {Record<string, string>} inherited - variables of the server, which say where the files are.
 * @return {Promise<Object>} the `settings` and `mcpServers` options, each when there is something.
 * @function computerSettings
 * @category Providers
 */
export async function computerSettings(
  inherited: Record<string, string>
): Promise<{ settings?: Settings; mcpServers?: Record<string, McpServerConfig> }> {
  const home = inherited["HOME"] || inherited["USERPROFILE"] || homedir();
  const folder = inherited["CLAUDE_CONFIG_DIR"];
  const [shared, state] = await Promise.all([
    json(join(folder || join(home, ".claude"), "settings.json")),
    json(join(folder || home, ".claude.json")),
  ]);
  const settings = shared && { ...shared };
  if (settings) {
    for (const key of LOGIN_SETTINGS) delete settings[key];
    if (settings["env"] && typeof settings["env"] === "object") {
      const dropped = new Set<string>(ACCOUNT_VARIABLES);
      settings["env"] = Object.fromEntries(
        Object.entries(settings["env"]).filter(([name]) => !dropped.has(name.toUpperCase()))
      );
    }
  }
  const servers = state?.["mcpServers"];
  return {
    ...(settings ? { settings: settings as Settings } : {}),
    ...(servers && typeof servers === "object"
      ? { mcpServers: servers as Record<string, McpServerConfig> }
      : {}),
  };
}
