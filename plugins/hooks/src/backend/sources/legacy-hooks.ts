/**
 * @module harness-hooks/backend/sources/legacy-hooks
 * @description Read-only discovery of the hooks other tools keep.
 * @summary Lists every command hook of the Claude Code and Codex files as an
 * import candidate. Nothing here runs or writes anything.
 */
import { readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import type { HookDialect } from "../../shared/contracts.js";
import type { LegacyHookCandidate } from "../../shared/store.js";
import { parseHookConfig } from "../../shared/protocol/parse.js";

interface LegacyFile {
  readonly harness: HookDialect;
  readonly path: string;
}

/**
 * @description The user files of other tools
 * @summary These are import candidates only: they never run as a source.
 * @param {string} home - home directory.
 * @return {LegacyFile[]} the two user files.
 * @function userLegacyFiles
 * @category Hooks
 */
export function userLegacyFiles(home: string): LegacyFile[] {
  return [
    { harness: "claude-code", path: join(home, ".claude", "settings.json") },
    { harness: "codex", path: join(home, ".codex", "hooks.json") },
  ];
}

function projectLegacyFiles(root: string): LegacyFile[] {
  return [
    { harness: "claude-code", path: join(root, ".claude", "settings.json") },
    { harness: "claude-code", path: join(root, ".claude", "settings.local.json") },
    { harness: "codex", path: join(root, ".codex", "hooks.json") },
  ];
}

/**
 * @description Scan the files of other tools for command hooks
 * @summary A missing or malformed file is skipped alone. A file listed in
 * `exclude` (one that already runs as a configured source) yields nothing.
 * @param {object} options - home directory, project root and excluded paths.
 * @return {Promise<LegacyHookCandidate[]>} one candidate per command hook.
 * @function scanLegacyHooks
 * @category Hooks
 */
export async function scanLegacyHooks(options: {
  home: string;
  projectRoot?: string;
  exclude?: ReadonlySet<string>;
}): Promise<LegacyHookCandidate[]> {
  const files = [
    ...userLegacyFiles(options.home),
    ...(options.projectRoot ? projectLegacyFiles(options.projectRoot) : []),
  ];
  const candidates = new Map<string, LegacyHookCandidate>();
  for (const { harness, path } of files) {
    let raw: unknown;
    try {
      if (options.exclude?.has(await realpath(path))) continue;
      raw = JSON.parse(await readFile(path, "utf8"));
    } catch {
      continue;
    }
    for (const [event, groups] of Object.entries(
      parseHookConfig(raw, harness).events
    )) {
      for (const group of groups) {
        for (const hook of group.hooks) {
          if (hook.command.trim() === "") continue;
          const candidateId = [path, event, group.matcher ?? "", hook.command].join("\u0000");
          candidates.set(candidateId, {
            candidateId,
            harness,
            event,
            ...(group.matcher !== undefined ? { matcher: group.matcher } : {}),
            command: hook.command,
            ...(hook.timeoutSec !== undefined ? { timeoutSec: hook.timeoutSec } : {}),
            sourceFile: path,
          });
        }
      }
    }
  }
  return [...candidates.values()];
}
