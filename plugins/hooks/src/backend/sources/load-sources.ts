/**
 * @module harness-hooks/backend/sources/load-sources
 * @description Read, hash and parse the configured hook source files.
 * @summary Each source is read once, its bytes are hashed for trust and parsed
 * by its dialect from the same bytes, so what runs is what was trusted. The
 * path is resolved with `realpath`; a project source that leaves its workspace
 * is refused as invalid.
 */
import { createHash } from "node:crypto";
import { readFile as readFileBytes, realpath as resolveRealpath } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type {
  HookSourceView,
  HooksSettings,
} from "../../shared/contracts.js";
import { expandHookPath, isValidHookPath } from "../../shared/settings.js";
import { hookCommandsOf, parseHookConfig, type ParsedHookConfig } from "../../shared/protocol/parse.js";
import type { MaybeContextualArg } from "@decaf-ts/core";
import { PROJECT_HOOK_FILES, PROJECT_HOOK_SOURCE_IDS } from "../../shared/store.js";
import { userLegacyFiles } from "./legacy-hooks.js";

/** The managed project files, loaded (and trust-checked) when they exist. */
const PROJECT_STORE_SOURCES = PROJECT_HOOK_FILES.map((file) => ({
  id: PROJECT_HOOK_SOURCE_IDS[file],
  scope: "project" as const,
  dialect: "claude-code" as const,
  path: join("<workspace>", ".harness", file),
}));

/** Trust lookup used while loading project sources. */
export interface HookTrustLookup {
  isTrusted(
    workspace: string,
    sourceId: string,
    sha256: string,
    ...args: MaybeContextualArg<any>
  ): Promise<boolean>;
}

/** Inputs for {@link loadHookSources}. */
export interface LoadHookSourcesOptions {
  settings: HooksSettings;
  /** Absolute session directory used for `<workspace>` expansion and containment. */
  workspace: string;
  /** Home directory for `~` expansion; defaults to `os.homedir()`. */
  home?: string;
  trustStore?: HookTrustLookup;
  /** Decaf context arguments forwarded to the trust lookup. */
  contextArgs?: MaybeContextualArg<any>;
  /** Injectable file reader (tests). */
  readFile?: (path: string) => Promise<Buffer>;
  /** Injectable realpath resolver (tests). */
  realpath?: (path: string) => Promise<string>;
}

/** One runnable source plus its public view. */
export interface LoadedHookSource {
  readonly view: HookSourceView;
  readonly parsed: ParsedHookConfig;
}

/** Result of loading every configured source. */
export interface LoadHookSourcesResult {
  readonly sources: HookSourceView[];
  readonly loaded: LoadedHookSource[];
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * @description Load, hash, parse and trust-check every configured source
 * @summary For each configured source: expand `~`/`<workspace>`, resolve with
 * `realpath`, read the bytes once, compute their sha256, parse the same bytes
 * with the source dialect, and keep the source runnable only when a user source
 * loaded or a project source's sha256 matches its trust record. Project paths
 * that resolve outside the workspace are refused as invalid. The managed
 * project files are added when present; the user files of other tools are
 * import candidates and are never loaded, even when a saved configuration
 * names them.
 * @param {LoadHookSourcesOptions} options - settings, workspace and trust lookup.
 * @return {Promise<LoadHookSourcesResult>} every row plus the runnable sources.
 * @function loadHookSources
 * @category Hooks
 */
export async function loadHookSources(
  options: LoadHookSourcesOptions
): Promise<LoadHookSourcesResult> {
  const home = options.home ?? (process.env["HOME"]?.trim() || homedir());
  const read = options.readFile ?? ((path: string) => readFileBytes(path));
  const realpath = options.realpath ?? ((path: string) => resolveRealpath(path));
  const workspace = options.workspace;
  let realWorkspace: string;
  try {
    realWorkspace = await realpath(workspace);
  } catch {
    realWorkspace = workspace;
  }
  const sources: HookSourceView[] = [];
  const loaded: LoadedHookSource[] = [];
  const importOnly = new Set<string>();
  for (const { path } of userLegacyFiles(home)) {
    importOnly.add(path);
    try {
      importOnly.add(await realpath(path));
    } catch {
      // Missing file: its plain path still matches.
    }
  }
  const configuredSources = options.settings.sources ?? [];
  const storeSources = PROJECT_STORE_SOURCES.filter(
    (store) => !configuredSources.some((source) => source.id === store.id)
  );

  for (const configured of [...configuredSources, ...storeSources]) {
    const base = {
      id: configured.id,
      scope: configured.scope,
      dialect: configured.dialect,
      path: configured.path,
      workspace,
    };
    if (!isValidHookPath(configured.path)) {
      sources.push({
        ...base,
        status: "invalid",
        events: [],
        skipped: 0,
        error: "Hook source path must be absolute",
      });
      continue;
    }
    const expanded = expandHookPath(configured.path, { workspace, home });
    let resolved: string;
    try {
      resolved = await realpath(expanded);
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT" && storeSources.includes(configured as never)) continue;
      sources.push({
        ...base,
        status: code === "ENOENT" ? "missing" : "invalid",
        resolvedPath: expanded,
        events: [],
        skipped: 0,
        ...(code === "ENOENT" ? {} : { error: formatError(error) }),
      });
      continue;
    }
    if (importOnly.has(resolved) || importOnly.has(expanded)) continue;
    if (
      configured.scope === "project" &&
      !isInside(realWorkspace, resolved)
    ) {
      sources.push({
        ...base,
        status: "invalid",
        resolvedPath: resolved,
        events: [],
        skipped: 0,
        error: "Project hook source must stay inside its workspace",
      });
      continue;
    }
    let bytes: Buffer;
    try {
      bytes = await read(resolved);
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      sources.push({
        ...base,
        status: code === "ENOENT" ? "missing" : "invalid",
        resolvedPath: resolved,
        events: [],
        skipped: 0,
        ...(code === "ENOENT" ? {} : { error: formatError(error) }),
      });
      continue;
    }
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    let raw: unknown;
    try {
      raw = JSON.parse(bytes.toString("utf8"));
    } catch (error: unknown) {
      sources.push({
        ...base,
        status: "invalid",
        resolvedPath: resolved,
        sha256,
        events: [],
        skipped: 0,
        error: `Invalid JSON: ${formatError(error)}`,
      });
      continue;
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      sources.push({
        ...base,
        status: "invalid",
        resolvedPath: resolved,
        sha256,
        events: [],
        skipped: 0,
        error: "Hook configuration must be a JSON object",
      });
      continue;
    }
    const parsed = parseHookConfig(raw, configured.dialect);
    const commands = hookCommandsOf(parsed);
    const events = Object.keys(parsed.events);
    let trusted = configured.scope !== "project";
    if (configured.scope === "project") {
      trusted = options.trustStore
        ? await options.trustStore.isTrusted(
            workspace,
            configured.id,
            sha256,
            ...(options.contextArgs ?? [])
          )
        : false;
    }
    const view: HookSourceView = {
      ...base,
      resolvedPath: resolved,
      status: trusted ? "loaded" : "untrusted",
      events,
      skipped: parsed.skipped,
      sha256,
      commands,
    };
    sources.push(view);
    if (trusted) loaded.push({ view, parsed });
  }
  return { sources, loaded };
}
