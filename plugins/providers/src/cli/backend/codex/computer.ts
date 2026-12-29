import { lstat, mkdir, readdir, readFile, realpath, symlink, unlink } from "node:fs/promises";
import type { Stats } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { CliConfig } from "../CliDriver";
import type { CliMcpServerRecord } from "../../shared/models/CliMcpServer";

/**
 * Entries of the home of this computer that a profile of the harness links while it is not
 * isolated. The login file, the sessions and the history are never in this list.
 */
export const CODEX_SHARED_ENTRIES = [
  "config.toml",
  "AGENTS.md",
  "skills",
  "plugins",
  "prompts",
  "rules",
] as const;

/** What the driver needs of how to run the program. */
type Configured = Pick<CliConfig, "inherited" | "variables" | "folder" | "isolated">;

/** Folder of the home of the person on this computer. */
function homeFolder(inherited: Record<string, string>): string {
  return (
    inherited["HOME"] || inherited["USERPROFILE"] || inherited["HOMEPATH"] || homedir()
  );
}

/**
 * @description The Codex home of this computer, with no profile
 * @param {Record<string, string>} inherited - variables of the server.
 * @return {string} the folder of the computer's home.
 * @function ownerCodexHome
 * @category Providers
 */
export function ownerCodexHome(inherited: Record<string, string>): string {
  const configured = inherited["CODEX_HOME"]?.trim();
  return configured ? configured : join(homeFolder(inherited), ".codex");
}

/**
 * @description The Codex home the program runs with
 * @summary The folder of a profile of the harness, the one of the user's variables, or the one
 * of this computer. It is where its configuration, its rules and its login are looked for; the
 * login file itself is never read.
 * @param {Configured} config - how to run the program.
 * @return {string} the folder.
 * @function activeCodexHome
 * @category Providers
 */
export function activeCodexHome(config: Configured): string {
  if (config.folder) return config.folder;
  const chosen = config.variables["CODEX_HOME"]?.trim();
  return chosen ? chosen : ownerCodexHome(config.inherited);
}

/** Whether an entry exists; any failure counts as absent. */
async function present(path: string): Promise<Stats | undefined> {
  try {
    return await lstat(path);
  } catch {
    return undefined;
  }
}

/**
 * @description Prepare the folder of a profile for the links of the configuration
 * @summary Not isolated, the folder links each entry of {@link CODEX_SHARED_ENTRIES} that exists
 * in the home of this computer; isolated, it removes the symlinks with those names. A real entry
 * the folder owns is never replaced or removed, and a target is never changed.
 * @param {Configured} config - how to run the program.
 * @return {Promise<void>} resolves when the folder is ready.
 * @function prepareCodexHome
 * @category Providers
 */
export async function prepareCodexHome(config: Configured): Promise<void> {
  const { folder } = config;
  if (!folder) return;
  if (!config.isolated) await mkdir(folder, { recursive: true, mode: 0o700 });
  const owner = ownerCodexHome(config.inherited);
  for (const name of CODEX_SHARED_ENTRIES) {
    const link = join(folder, name);
    const current = await present(link);
    if (config.isolated) {
      if (current?.isSymbolicLink()) await unlink(link).catch(() => undefined);
      continue;
    }
    const target = join(owner, name);
    const from = await present(target);
    if (!from) {
      if (current?.isSymbolicLink()) await unlink(link).catch(() => undefined);
      continue;
    }
    if (current?.isSymbolicLink()) {
      let same: boolean;
      try {
        same = (await realpath(link)) === (await realpath(target));
      } catch {
        same = false;
      }
      if (same) continue;
      await unlink(link);
    } else if (current) {
      // The folder owns a real entry here: it is never removed.
      continue;
    }
    await symlink(target, link).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    });
  }
}

/**
 * @description Whether a Codex home has command rule files
 * @summary A `.rules` file under `rules/` may approve a command without asking the harness.
 * @param {string} home - folder of the home in use.
 * @return {Promise<boolean>} `true` when at least one command rule file exists.
 * @function codexHasRules
 * @category Providers
 */
export async function codexHasRules(home: string): Promise<boolean> {
  try {
    const entries = await readdir(join(home, "rules"));
    return entries.some((name) => name.endsWith(".rules"));
  } catch {
    return false;
  }
}

/**
 * @description The text of the `config.toml` of a home; `undefined` when there is none
 * @param {string} home - folder of the home.
 * @return {Promise<string | undefined>} the text.
 * @function readCodexConfig
 * @category Providers
 */
export async function readCodexConfig(home: string): Promise<string | undefined> {
  try {
    return await readFile(join(home, "config.toml"), "utf8");
  } catch {
    return undefined;
  }
}

/** Splits a dotted TOML key path, keeping quoted keys whole. */
function keyPath(raw: string): string[] {
  const parts: string[] = [];
  let current = "";
  let quote: '"' | "'" | undefined;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]!;
    if (quote) {
      if (char === quote) {
        quote = undefined;
      } else if (quote === '"' && char === "\\" && index + 1 < raw.length) {
        index += 1;
        current += raw[index]!;
      } else {
        current += char;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === ".") {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  parts.push(current.trim());
  return parts.filter((part) => part.length > 0);
}

/** The path of a table header line, `undefined` when the line is not one. */
function tablePath(line: string): string[] | undefined {
  const match = /^\s*\[([^[\]]+)\]\s*(?:#.*)?$/u.exec(line);
  return match ? keyPath(match[1]!) : undefined;
}

/**
 * @description The names of the MCP servers of a `config.toml`
 * @summary Reads the headers `[mcp_servers.<name>]` of the file, quoted or bare, and returns each
 * name once in the order it appears.
 * @param {string | undefined} toml - the text of the file.
 * @return {string[]} the names.
 * @function codexMcpServerNames
 * @category Providers
 */
export function codexMcpServerNames(toml: string | undefined): string[] {
  if (!toml) return [];
  const names: string[] = [];
  const seen = new Set<string>();
  for (const line of toml.split(/\r?\n/)) {
    const path = tablePath(line);
    if (!path || path[0] !== "mcp_servers" || path.length < 2) continue;
    const name = path[1]!.slice(0, 200);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

/**
 * @description Whether a `config.toml` already trusts a workspace folder
 * @summary Reads only the `trust_level` of the `[projects."<cwd>"]` table; the harness never
 * changes the trust of a folder and never writes this file.
 * @param {string | undefined} toml - the text of the file.
 * @param {string} cwd - folder of the workspace.
 * @return {boolean} `true` when the configuration already trusts it.
 * @function codexTrustsFolder
 * @category Providers
 */
export function codexTrustsFolder(toml: string | undefined, cwd: string): boolean {
  if (!toml) return false;
  let inside = false;
  for (const line of toml.split(/\r?\n/)) {
    const path = tablePath(line);
    if (path) {
      inside = path.length === 2 && path[0] === "projects" && path[1] === cwd;
      continue;
    }
    if (!inside) continue;
    if (/^\s*trust_level\s*=\s*["']trusted["']/.test(line)) return true;
  }
  return false;
}

/**
 * @description The codex configuration of one MCP server of the settings
 * @summary A command server carries `command` and its `args`; a URL server carries `url`; one
 * with neither is disabled. Every one is `enabled: true` unless it has nothing to start.
 * @param {CliMcpServerRecord} server - the MCP server of the settings.
 * @return {Record<string, unknown>} the `mcp_servers` entry of the server.
 * @function codexServerConfig
 * @category Providers
 */
export function codexServerConfig({
  name,
  command,
  url,
}: CliMcpServerRecord): Record<string, unknown> {
  void name;
  const [program, ...args] = command ?? [];
  if (program) return { command: program, ...(args.length ? { args } : {}), enabled: true };
  if (url) return { url, enabled: true };
  return { enabled: false };
}

/**
 * @description The configuration overrides of an isolated thread
 * @summary Chooses the `openai` provider, drops the notifications and turns off the features
 * `hooks`, `plugins` and `apps`; each MCP server of the home in use is disabled by name and each
 * server of the settings is given. The program reads no other configuration of this computer.
 * @param {string | undefined} homeConfig - text of the `config.toml` of the home in use.
 * @param {CliMcpServerRecord[]} servers - the MCP servers of the settings that are on.
 * @return {Record<string, unknown>} the config overrides.
 * @function codexIsolationConfig
 * @category Providers
 */
export function codexIsolationConfig(
  homeConfig: string | undefined,
  servers: readonly CliMcpServerRecord[]
): Record<string, unknown> {
  const mcp_servers: Record<string, unknown> = {};
  for (const name of codexMcpServerNames(homeConfig)) mcp_servers[name] = { enabled: false };
  for (const server of servers) mcp_servers[server.name] = codexServerConfig(server);
  return {
    model_provider: "openai",
    notify: [],
    features: { hooks: false, plugins: false, apps: false },
    ...(Object.keys(mcp_servers).length ? { mcp_servers } : {}),
  };
}
