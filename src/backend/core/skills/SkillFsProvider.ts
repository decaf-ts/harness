import {
  existsSync,
  realpathSync,
  watch as watchFs,
  type FSWatcher,
} from "node:fs";
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  stat,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import {
  basename,
  dirname,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { Logging } from "@decaf-ts/logging";
import { resolveHarnessHome } from "../config";
import { isPathInside } from "../tools/FileSystemService";
import {
  DEFAULT_SKILL_INVOCATION_POLICY,
  isSkillName,
  type SkillInvocationPolicy,
} from "../../../shared/skills";
import type { SkillPreferences } from "../../../shared/settings";
import type { SkillImportHarness } from "../../../shared/skills/library";
import {
  SKILL_LAYERS,
  SkillError,
  isWritableSkillLayer,
  type SkillCandidate,
  type SkillContent,
  type SkillDiscoveryResult,
  type SkillLayer,
  type SkillProvider,
} from "./SkillRegistryService";

const log = Logging.for("HarnessSkillFsProvider");

/**
 * @description Maximum size in bytes of one skill file
 * @summary Files larger than 256 KiB are skipped during discovery and load with
 * one warning. The source endpoint also reads at most this many bytes.
 * @const SKILL_FILE_MAX_BYTES
 * @category Skills
 */
export const SKILL_FILE_MAX_BYTES = 256 * 1024;

/**
 * @description Configuration for the filesystem skill provider
 * @summary Overrides the default roots per layer and controls watching. Roots
 * are checked in layer order; the first root of a layer is the write target.
 * `projectRoots` and `userRoots` replace the defaults from
 * {@link defaultSkillRoots}. When an explicit `projectRoots` or `userRoots`
 * array is supplied, the corresponding new agents root family
 * (`projectAgentRoots` / `userAgentRoots`) defaults to empty unless supplied,
 * keeping isolated test providers limited to their configured roots.
 * `customRoots` defaults to no roots.
 * @interface SkillFsProviderConfig
 * @category Skills
 */
export interface SkillFsProviderConfig {
  /** Workspace used to derive the default project and user roots. */
  workspaceRoot?: string;
  /** Project-harness-layer roots; defaults to `<projectRoot>/.harness/skills` (and `<workspace>/.harness/skills` first when they differ). */
  projectRoots?: string[];
  /**
   * Additional `project`-layer roots resolved on every discovery.
   * @summary The work folder's skills of each workspace
   * (`<workspace>/<workFolder>/skills`) come from here, so a new workspace or
   * a changed setting is seen without a restart, like the static roots.
   */
  extraProjectRoots?: () => Promise<string[]>;
  /** Project-agents-layer roots; defaults to `<projectRoot>/.agents/skills`. */
  projectAgentRoots?: string[];
  /** Custom-layer roots; defaults to an empty list. */
  customRoots?: string[];
  /** User-harness-layer roots; defaults to `~/.decaf-harness/skills`. */
  userRoots?: string[];
  /** User-agents-layer roots; defaults to `~/.agents/skills`. */
  userAgentRoots?: string[];
  /** Whether to watch roots for changes; defaults to `true`. */
  watch?: boolean;
  /** Debounce window in milliseconds for watch events; defaults to `50`. */
  debounceMs?: number;
}

/**
 * @description Default watch settings for the filesystem provider
 * @summary Watching is enabled with a 50 ms debounce. `SkillFsProvider` uses
 * these values when the corresponding config field is omitted.
 * @const DEFAULT_SKILL_FS_CONFIG
 * @category Skills
 */
export const DEFAULT_SKILL_FS_CONFIG = {
  watch: true,
  debounceMs: 50,
};

/**
 * @description Default roots for the five filesystem skill sources
 * @summary Returned by {@link defaultSkillRoots}.
 * @interface SkillDefaultRoots
 * @category Skills
 */
export interface SkillDefaultRoots {
  /** Project-harness roots (`project`, rank 100). */
  project: string[];
  /** Project-agents roots (`project-agents`, rank 200). */
  projectAgents: string[];
  /** Custom roots (`custom`, rank 300). */
  custom: string[];
  /** User-harness roots (`user`, rank 400). */
  user: string[];
  /** User-agents roots (`user-agents`, rank 500). */
  userAgents: string[];
}

/**
 * @description Find the nearest ancestor of a workspace containing `.git`
 * @summary Uses a synchronous existence check so default roots can be computed
 * in the provider constructor. Falls back to the workspace root itself.
 * @param {string} workspaceRoot - absolute workspace root.
 * @return {string} the project root.
 * @function findSkillProjectRoot
 * @category Skills
 */
export function findSkillProjectRoot(workspaceRoot: string): string {
  let current = resolve(workspaceRoot);
  for (;;) {
    if (existsSync(join(current, ".git"))) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(workspaceRoot);
    current = parent;
  }
}

/**
 * @description Compute the default filesystem skill roots
 * @summary The project root is the nearest `.git` ancestor of `workspaceRoot`,
 * else `workspaceRoot`. `project` scans `<workspace>/.harness/skills` first
 * (the write target) and `<projectRoot>/.harness/skills` next when they differ;
 * `project-agents` scans `<projectRoot>/.agents/skills`; `custom` is empty;
 * `user` scans `<harness home>/skills` (resolved through `resolveHarnessHome`,
 * which expands `HARNESS__HOME`, the stored choice or `~/.decaf-harness`);
 * `user-agents` scans `~/.agents/skills` (`~` is `HOME` when set, else
 * `homedir()`). The workspace
 * root is resolved to an absolute path; `process.cwd()` is used when omitted.
 * @param {string} [workspaceRoot] - workspace root used for the project roots.
 * @return {SkillDefaultRoots} the default roots per layer.
 * @function defaultSkillRoots
 * @category Skills
 */
export function defaultSkillRoots(
  workspaceRoot: string = process.cwd()
): SkillDefaultRoots {
  const workspace = resolve(workspaceRoot);
  const projectRoot = findSkillProjectRoot(workspace);
  const workspaceHarness = join(workspace, ".harness", "skills");
  const projectHarness = join(projectRoot, ".harness", "skills");
  const home = process.env.HOME?.trim() || homedir();
  return {
    project:
      workspaceHarness === projectHarness
        ? [workspaceHarness]
        : [workspaceHarness, projectHarness],
    projectAgents: [join(projectRoot, ".agents", "skills")],
    custom: [],
    user: [join(resolveHarnessHome(), "skills")],
    userAgents: [join(home, ".agents", "skills")],
  };
}

interface ParsedSkill {
  name: string;
  description: string;
  content: string;
  invocation: SkillInvocationPolicy;
}

/**
 * @description Read the top-level fields of a front matter block
 * @summary Only unindented `key: value` lines are keys, so nested ones never
 * override them. A block scalar (`|`, `>`, with an optional chomping mark)
 * takes the indented and blank lines that follow it, joined by line breaks or
 * by spaces. A value wrapped in a matching pair of quotes loses the pair. Any
 * other value takes the indented lines that follow it, joined by spaces.
 */
function frontmatterFields(header: string): Record<string, string> {
  const data: Record<string, string> = {};
  const lines = header.split("\n");
  let index = 0;
  while (index < lines.length) {
    const match = /^([A-Za-z0-9_-]+):(?:\s*(.*))?$/.exec(lines[index++]);
    if (!match) continue;
    const key = match[1];
    const rest = (match[2] ?? "").trim();
    if (/^[|>][+-]?$/.test(rest)) {
      const block: string[] = [];
      while (index < lines.length && /^([ \t]|\s*$)/.test(lines[index])) {
        block.push(lines[index++].replace(/^[ \t]+/, ""));
      }
      data[key] = rest.startsWith("|")
        ? block.join("\n").trim()
        : block.join(" ").replace(/[ \t]+/g, " ").trim();
      continue;
    }
    if (/^(".*"|'.*')$/.test(rest)) {
      data[key] = rest.slice(1, -1);
      continue;
    }
    const parts = [rest];
    while (index < lines.length && /^([ \t]|\s*$)/.test(lines[index])) {
      const next = lines[index++].trim();
      if (next) parts.push(next);
    }
    data[key] = parts.join(" ").trim();
  }
  return data;
}

/**
 * @description Split a skill file into its front matter fields and body
 * @summary Reads the top-level fields between the leading and closing `---`
 * lines; plain and block values may span several lines, and nested keys are
 * ignored. A file without front matter is all body.
 * @param {string} raw - the whole skill file.
 * @return {Object} the `data` fields and the `body` after the front matter.
 * @function parseFrontmatter
 * @category Skills
 */
export function parseFrontmatter(raw: string): {
  data: Record<string, string>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---")) {
    return { data: {}, body: normalized };
  }
  const end = normalized.indexOf("\n---", 3);
  if (end < 0) return { data: {}, body: normalized };
  return {
    data: frontmatterFields(normalized.slice(3, end)),
    body: normalized.slice(end + 4).replace(/^\n+/, ""),
  };
}

function parseInvocation(
  data: Record<string, string>
): SkillInvocationPolicy {
  const disableModel = data["disable-model-invocation"]?.trim().toLowerCase();
  const userInvocable = data["user-invocable"]?.trim().toLowerCase();
  return {
    modelInvocable:
      disableModel === "true"
        ? false
        : DEFAULT_SKILL_INVOCATION_POLICY.modelInvocable,
    userInvocable:
      userInvocable === "false"
        ? false
        : DEFAULT_SKILL_INVOCATION_POLICY.userInvocable,
  };
}

function firstParagraph(body: string): string {
  for (const line of body.split("\n")) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    return text.slice(0, 300);
  }
  return "";
}

/**
 * @description Skill directories of the other agents that can be imported
 * @summary Also the only places a link inside the user root may point to.
 * @return {Array<Object>} `id` and absolute `dir` per agent, in scan order.
 * @function skillImportSources
 * @category Skills
 */
export function skillImportSources(): Array<{
  id: SkillImportHarness;
  dir: string;
}> {
  const home = process.env.HOME?.trim() || homedir();
  return [
    { id: "claude-code", dir: join(home, ".claude", "skills") },
    { id: "codex", dir: join(home, ".codex", "skills") },
    { id: "opencode", dir: join(home, ".config", "opencode", "skills") },
  ];
}

/** Real paths a skill of one root may live in: the root, plus the import sources for user roots. */
async function trustedRoots(
  layer: SkillLayer,
  realRoot: string
): Promise<string[]> {
  if (layer !== "user") return [realRoot];
  const sources = await Promise.all(
    skillImportSources().map(({ dir }) => realpath(dir).catch(() => undefined))
  );
  return [realRoot, ...sources.filter((dir): dir is string => !!dir)];
}

function parseSkillFile(raw: string, fallbackName: string): ParsedSkill {
  const { data, body } = parseFrontmatter(raw);
  return {
    name: data.name || fallbackName,
    description: data.description || firstParagraph(body),
    content: body,
    invocation: parseInvocation(data),
  };
}

/**
 * @description Filesystem-backed skill provider
 * @summary Reads skills from the five ranked filesystem sources: project
 * `.harness/skills`, project `.agents/skills`, custom roots, user
 * `~/.decaf-harness/skills`, and user `~/.agents/skills`. A skill is either a
 * directory containing `SKILL.md` or a top-level `*.md` file; optional YAML
 * frontmatter supplies `name`, `description`, `disable-model-invocation` and
 * `user-invocable`, with the directory or file name as the name fallback and
 * the first non-heading body line (truncated to 300 characters) as the
 * description fallback.
 *
 * Files larger than 256 KiB, names that are not kebab-case, and symlinks whose
 * real path leaves their root are skipped with one warning each; a link in a
 * `user` root may also lead into the {@link skillImportSources} folders. A root
 * that cannot be read sets `complete: false` while the other roots still load.
 *
 * An optional `extraProjectRoots` resolver adds dynamic `project` roots (the
 * work folder skills of every workspace) on each discovery; the registry calls
 * {@link refreshRoots} after a workspace or work-folder change so the new root
 * is watched and published without a restart.
 *
 * `save` writes `<root>/<name>/SKILL.md` under the first configured root of the
 * requested writable layer and schedules a change notification. When watching
 * is enabled, roots that already exist are watched recursively (falling back to
 * a non-recursive watch) and changes are debounced before invoking the
 * callback. {@link configure} applies custom roots and watching live.
 * @class SkillFsProvider
 * @category Skills
 * @implements SkillProvider
 * @example
 * ```typescript
 * const provider = new SkillFsProvider({ watch: false });
 * const discovery = await provider.discover();
 * const skill = await provider.load(discovery.skills[0].name);
 * ```
 */
export class SkillFsProvider implements SkillProvider {
  /**
   * @description Provider name used for registration
   * @type {string}
   * @category Skills
   */
  readonly name = "filesystem";
  /**
   * @description Layers this provider can serve
   * @type {Array<SkillLayer>}
   * @category Skills
   */
  readonly layers = SKILL_LAYERS;

  private readonly roots: Record<SkillLayer, string[]>;
  private readonly extraProjectRoots?: () => Promise<string[]>;
  /** Last resolved extra project roots, used by the synchronous mutation check. */
  private resolvedExtraRoots: string[] = [];
  /** Root list of the last watcher pass, to refresh only when it changed. */
  private watchedRoots: string[] = [];
  private watchEnabled: boolean;
  private readonly debounceMs: number;
  private readonly watchers = new Map<string, FSWatcher>();
  private readonly ancestorWatchers = new Map<
    string,
    { watcher: FSWatcher; path: string }
  >();
  private readonly pendingWatches = new Set<string>();
  private readonly running = new Set<Promise<unknown>>();
  private onChange?: () => void;
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;

  /**
   * @description Create a filesystem skill provider
   * @summary Resolves roots and watch settings, applying defaults for omitted
   * fields. The constructor performs no filesystem access beyond checking the
   * `.git` ancestors for the default project root and starts no watchers; use
   * {@link watch} to begin watching.
   * @param {SkillFsProviderConfig} [config] - root overrides and watch settings.
   * @category Skills
   */
  constructor(config: SkillFsProviderConfig = {}) {
    const defaults = defaultSkillRoots(config.workspaceRoot);
    this.roots = {
      project: config.projectRoots ?? defaults.project,
      "project-agents":
        config.projectAgentRoots ??
        (config.projectRoots === undefined ? defaults.projectAgents : []),
      custom: [...(config.customRoots ?? [])],
      user: config.userRoots ?? defaults.user,
      "user-agents":
        config.userAgentRoots ??
        (config.userRoots === undefined ? defaults.userAgents : []),
    };
    this.watchEnabled = config.watch ?? DEFAULT_SKILL_FS_CONFIG.watch;
    this.debounceMs = config.debounceMs ?? DEFAULT_SKILL_FS_CONFIG.debounceMs;
    this.extraProjectRoots = config.extraProjectRoots;
  }

  /** Roots of one layer, with the dynamic work-folder roots merged into `project`. */
  private async rootsFor(layer: SkillLayer): Promise<string[]> {
    if (layer !== "project" || !this.extraProjectRoots) return this.roots[layer];
    let extra: string[];
    try {
      extra = (await this.extraProjectRoots())
        .filter((root) => typeof root === "string" && root.length > 0)
        .map((root) => resolve(root));
    } catch (error: unknown) {
      log.warn(
        `Failed to resolve the extra project skill roots: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      extra = this.resolvedExtraRoots;
    }
    this.resolvedExtraRoots = extra;
    const merged = [...this.roots.project];
    for (const root of extra) if (!merged.includes(root)) merged.push(root);
    return merged;
  }

  /**
   * @description Re-resolve the dynamic project roots after a setting change
   * @summary Compares the full root list of every layer with the watched one;
   * only when it changed does it start watchers for the roots now present and
   * schedule one change notification. Watchers and ancestor watchers of roots
   * that left the list are closed either way, so a changed `workFolder` leaves
   * nothing behind.
   * @return {void}
   * @category Skills
   */
  refreshRoots(): void {
    if (this.disposed) return;
    void this.applyRoots();
  }

  private async applyRoots(): Promise<void> {
    if (this.disposed) return;
    const roots: string[] = [];
    for (const layer of SKILL_LAYERS) {
      for (const root of await this.rootsFor(layer)) {
        if (!roots.includes(root)) roots.push(root);
      }
    }
    const keep = new Set(roots);
    for (const root of [...this.watchers.keys()]) {
      if (!keep.has(root)) this.closeWatcher(root);
    }
    for (const root of [...this.ancestorWatchers.keys()]) {
      if (!keep.has(root)) this.closeAncestor(root);
    }
    const changed =
      roots.length !== this.watchedRoots.length ||
      roots.some((root, index) => root !== this.watchedRoots[index]);
    if (!changed) return;
    this.watchedRoots = roots;
    if (this.watchEnabled) await this.startWatchers();
    this.schedule();
  }

  /**
   * @description Discover skills across every configured root and layer
   * @summary Scans roots in layer order, reading `SKILL.md` from skill
   * directories and standalone `*.md` files. Missing roots are skipped; a root
   * that exists but cannot be read marks the result incomplete while the other
   * roots still load. Files over 256 KiB, symlinks leaving their root (in a
   * `user` root, also leaving the import sources), and non-kebab-case names are
   * skipped with one warning each.
   * @return {Promise<SkillDiscoveryResult>} candidates and whether every root could be read.
   * @category Skills
   */
  discover(): Promise<SkillDiscoveryResult> {
    if (this.disposed) {
      return Promise.resolve({ skills: [], complete: false });
    }
    const run = this.discoverNow();
    this.running.add(run);
    void run.then(
      () => this.running.delete(run),
      () => this.running.delete(run)
    );
    return run;
  }

  private async discoverNow(): Promise<SkillDiscoveryResult> {
    const candidates: SkillCandidate[] = [];
    let complete = true;
    for (const layer of SKILL_LAYERS) {
      if (this.disposed) return { skills: [], complete: false };
      for (const root of await this.rootsFor(layer)) {
        if (this.disposed) return { skills: [], complete: false };
        let entries;
        try {
          entries = await readdir(root, { withFileTypes: true });
        } catch (error: unknown) {
          const code = (error as NodeJS.ErrnoException).code;
          if (code === "ENOENT") continue;
          complete = false;
          log.warn(
            `Failed to read skill root "${root}": ${
              error instanceof Error ? error.message : String(error)
            }`
          );
          continue;
        }
        let realRoot: string;
        try {
          realRoot = await realpath(root);
        } catch (error: unknown) {
          complete = false;
          log.warn(
            `Failed to resolve skill root "${root}": ${
              error instanceof Error ? error.message : String(error)
            }`
          );
          continue;
        }
        const trusted = await trustedRoots(layer, realRoot);
        for (const entry of entries) {
          const entryPath = join(root, entry.name);
          let isDirectory = entry.isDirectory();
          let isFile = entry.isFile();
          if (entry.isSymbolicLink()) {
            let realEntry: string;
            try {
              realEntry = await realpath(entryPath);
            } catch {
              log.warn(`Skipping skill entry "${entryPath}": broken symlink`);
              continue;
            }
            if (!trusted.some((base) => isPathInside(base, realEntry))) {
              log.warn(
                `Skipping skill entry "${entryPath}": symlink leaves its root`
              );
              continue;
            }
            try {
              const target = await stat(realEntry);
              isDirectory = target.isDirectory();
              isFile = target.isFile();
            } catch {
              log.warn(`Skipping skill entry "${entryPath}": unreadable symlink`);
              continue;
            }
          }
          const path = isDirectory
            ? join(entryPath, "SKILL.md")
            : isFile && entry.name.endsWith(".md")
            ? entryPath
            : undefined;
          if (!path) continue;
          const raw = await this.readSkillFile(
            trusted, path, true);
          if (raw === undefined) continue;
          const fallbackName = isDirectory
            ? entry.name
            : basename(entry.name, ".md");
          const parsed = parseSkillFile(raw, fallbackName);
          if (!isSkillName(parsed.name)) {
            log.warn(
              `Skipping skill "${path}": name "${parsed.name}" is not kebab-case`
            );
            continue;
          }
          candidates.push({
            name: parsed.name,
            description: parsed.description,
            source: layer,
            path,
            invocation: parsed.invocation,
          });
        }
      }
    }
    return { skills: candidates, complete };
  }

  /**
   * @description Load one skill's content from the filesystem
   * @summary Re-discovers all candidates and selects the first candidate with
   * the requested name, so the provider's own layer order determines the match.
   * The file is read again under the same size and symlink rules as discovery;
   * the returned entry uses the requested name and carries the parsed body as
   * `content`.
   * @param {string} name - the skill name to load.
   * @return {Promise<SkillContent | undefined>} the skill content, or `undefined` when no candidate matches.
   * @category Skills
   */
  async load(name: string): Promise<SkillContent | undefined> {
    const { skills: candidates } = await this.discover();
    const candidate = candidates.find((entry) => entry.name === name);
    if (!candidate?.path) return undefined;
    let candidateReal: string;
    try {
      candidateReal = await realpath(candidate.path);
    } catch {
      return undefined;
    }
    let trusted: string[] | undefined;
    for (const layer of SKILL_LAYERS) {
      for (const root of await this.rootsFor(layer)) {
        try {
          const bases = await trustedRoots(layer, await realpath(root));
          if (
            isPathInside(root, candidate.path) &&
            bases.some((base) => isPathInside(base, candidateReal))
          ) {
            trusted = bases;
            break;
          }
        } catch {
          // Root missing or unreadable; try the next root.
        }
      }
      if (trusted) break;
    }
    if (!trusted) return undefined;
    const raw = await this.readSkillFile(trusted, candidate.path, true);
    if (raw === undefined) return undefined;
    const fallbackName =
      basename(candidate.path) === "SKILL.md"
        ? basename(join(candidate.path, ".."))
        : basename(candidate.path, ".md");
    const parsed = parseSkillFile(raw, fallbackName);
    if (!isSkillName(parsed.name)) return undefined;
    return {
      ...candidate,
      name,
      invocation: parsed.invocation,
      content: parsed.content,
    };
  }

  /**
   * @description Apply skill preferences live on this provider
   * @summary Replaces the custom roots and the watching flag on the same
   * instance. Watching stops all watches when disabled and starts them for the
   * current roots when enabled; removed roots lose their watcher.
   * @param {SkillPreferences} preferences - the validated skills group.
   * @return {void}
   * @category Skills
   */
  configure(preferences: SkillPreferences): void {
    if (this.disposed) return;
    const nextCustom = [...preferences.customRoots];
    const removed = this.roots.custom.filter(
      (root) => !nextCustom.includes(root)
    );
    this.roots.custom = nextCustom;
    this.watchEnabled = preferences.watch;
    for (const root of removed) {
      this.closeWatcher(root);
      this.closeAncestor(root);
    }
    if (!this.watchEnabled) {
      for (const watcher of this.watchers.values()) watcher.close();
      this.watchers.clear();
      for (const entry of this.ancestorWatchers.values()) entry.watcher.close();
      this.ancestorWatchers.clear();
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = undefined;
      }
      return;
    }
    void this.startWatchers();
  }

  /**
   * @description Write a skill into the first root of a layer
   * @summary Creates `<root>/<name>` if needed, writes the raw content to
   * `SKILL.md`, starts watching that root when watching is enabled, and
   * schedules a debounced change notification. Other roots of the same layer are
   * not written. A skill whose folder or `SKILL.md` is a link is refused, so the
   * original is never written; a root that is itself a link is followed. Only the writable layers (`project`, `custom`, `user`) accept
   * writes.
   * @param {string} name - the skill name; used as the directory name.
   * @param {string} content - the skill file content, including optional frontmatter.
   * @param {SkillLayer} layer - the layer whose first root receives the file.
   * @return {Promise<void>} resolves after the file and directory are written.
   * @throws {SkillError} with `SKILL_SAVE_UNAVAILABLE` (501) when the layer is not writable or has no configured root, or (409) when the skill is
   * a link.
   * @category Skills
   */
  async save(
    name: string,
    content: string,
    layer: SkillLayer
  ): Promise<void> {
    if (!isWritableSkillLayer(layer)) {
      throw new SkillError(
        `The "${layer}" skill layer is read-only`,
        "SKILL_SAVE_UNAVAILABLE",
        501
      );
    }
    const root = this.roots[layer][0];
    if (!root) {
      throw new SkillError(
        `No filesystem root is configured for the "${layer}" skill layer`,
        "SKILL_SAVE_UNAVAILABLE",
        501
      );
    }
    const directory = join(root, name);
    // A linked entry is a file of somewhere else: it is never written.
    if (
      (await isLink(directory)) ||
      (await isLink(join(directory, "SKILL.md")))
    ) {
      throw new SkillError(
        `Skill "${name}" is a link to another folder and cannot be saved here`,
        "SKILL_SAVE_UNAVAILABLE",
        409
      );
    }
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "SKILL.md"), content, "utf8");
    if (this.watchEnabled) void this.ensureWatched(root);
    this.schedule();
  }

  /**
   * @description Invalidate discovery after a tool actor mutates a skill path
   * @summary Tool execution does not necessarily flow through `fs.watch` (the
   * write may target a directory that did not exist when the provider started).
   * The tool pipeline calls this after `fs_write`/`fs_edit` so a first-time
   * `SKILL.md` creation refreshes the catalog without a restart.
   * @param {string} path - the absolute or workspace-relative mutated path.
   * @return {boolean} true when the path is inside a configured skill root.
   * @category Skills
   */
  observeMutation(path: string): boolean {
    if (this.disposed) return false;
    const target = resolve(path);
    let targetReal: string | undefined;
    try {
      targetReal = realpathSync(target);
    } catch {
      // Target does not exist yet; fall back to the syntactic check.
    }
    const inside = SKILL_LAYERS.some((layer) =>
      (layer === "project"
        ? [...this.roots.project, ...this.resolvedExtraRoots]
        : this.roots[layer]
      ).some((root) => {
        if (isPathInside(root, target)) return true;
        if (targetReal === undefined) return false;
        try {
          return isPathInside(realpathSync(root), targetReal);
        } catch {
          return false;
        }
      })
    );
    if (!inside) return false;
    this.schedule();
    return true;
  }

  /**
   * @description Watch every configured root for changes
   * @summary Stores the callback and, when watching is enabled, starts a
   * recursive watcher on each root that already exists. Watch events are
   * debounced by the configured interval. Only one callback is active; calling
   * this again replaces it. The returned disposer is idempotent, closes every
   * watcher, clears pending timers, and prevents further notifications.
   * @param {function(): void} onChange - callback invoked after a debounced change.
   * @return {function(): void} a disposer that stops watching and clears the callback.
   * @category Skills
   */
  watch(onChange: () => void): () => void | Promise<void> {
    this.onChange = onChange;
    if (this.watchEnabled) void this.startWatchers();
    return () => this.dispose();
  }

  private async startWatchers(): Promise<void> {
    const roots: string[] = [];
    for (const layer of SKILL_LAYERS) {
      for (const root of await this.rootsFor(layer)) {
        if (!roots.includes(root)) roots.push(root);
      }
    }
    const keep = new Set(roots);
    for (const root of [...this.watchers.keys()]) {
      if (!keep.has(root)) this.closeWatcher(root);
    }
    for (const root of [...this.ancestorWatchers.keys()]) {
      if (!keep.has(root)) this.closeAncestor(root);
    }
    this.watchedRoots = roots;
    for (const root of roots) void this.ensureWatched(root);
  }

  /**
   * Read one skill file after checking its size and that its real path stays
   * inside one of the `trusted` directories. Returns `undefined` (and logs one warning when the
   * problem is not a missing file) when the file is skipped.
   */
  private async readSkillFile(
    trusted: string[],
    path: string,
    warn: boolean
  ): Promise<string | undefined> {
    let info;
    try {
      info = await stat(path);
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return undefined;
      if (warn) {
        log.warn(
          `Skipping skill "${path}": ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      return undefined;
    }
    if (!info.isFile()) return undefined;
    let realPath: string;
    try {
      realPath = await realpath(path);
    } catch {
      if (warn) log.warn(`Skipping skill "${path}": unreadable symlink`);
      return undefined;
    }
    if (!trusted.some((base) => isPathInside(base, realPath))) {
      if (warn) {
        log.warn(`Skipping skill "${path}": symlink leaves its root`);
      }
      return undefined;
    }
    if (info.size > SKILL_FILE_MAX_BYTES) {
      if (warn) {
        log.warn(
          `Skipping skill "${path}": ${info.size} bytes exceeds ${SKILL_FILE_MAX_BYTES} bytes`
        );
      }
      return undefined;
    }
    try {
      return await readFile(path, "utf8");
    } catch (error: unknown) {
      if (warn) {
        log.warn(
          `Skipping skill "${path}": ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
      return undefined;
    }
  }

  private async ensureWatched(root: string): Promise<void> {
    if (
      !this.watchEnabled ||
      this.disposed ||
      this.watchers.has(root) ||
      this.pendingWatches.has(root)
    ) {
      return;
    }
    this.pendingWatches.add(root);
    try {
      let isDirectory: boolean;
      try {
        isDirectory = (await stat(root)).isDirectory();
      } catch {
        isDirectory = false;
      }
      if (
        !this.watchEnabled ||
        this.disposed ||
        !this.isWatchedRoot(root) ||
        this.watchers.has(root)
      ) {
        return;
      }
      if (!isDirectory) {
        await this.watchAncestor(root);
        return;
      }
      this.closeAncestor(root);
      const notify = (): void => this.schedule();
      try {
        const watcher = watchFs(root, { recursive: true }, notify);
        watcher.on("error", () => {
          this.closeWatcher(root, watcher);
          void this.ensureWatched(root);
        });
        if (!this.watchEnabled || this.disposed) {
          watcher.close();
          return;
        }
        this.watchers.set(root, watcher);
      } catch {
        try {
          const watcher = watchFs(root, notify);
          watcher.on("error", () => {
            this.closeWatcher(root, watcher);
            void this.ensureWatched(root);
          });
          if (!this.watchEnabled || this.disposed) {
            watcher.close();
            return;
          }
          this.watchers.set(root, watcher);
        } catch {
          await this.watchAncestor(root);
        }
      }
    } finally {
      this.pendingWatches.delete(root);
    }
  }

  private isWatchedRoot(root: string): boolean {
    return SKILL_LAYERS.some(
      (layer) =>
        this.roots[layer].includes(root) ||
        (layer === "project" && this.resolvedExtraRoots.includes(root))
    );
  }

  private async watchAncestor(root: string): Promise<void> {
    if (!this.watchEnabled || this.disposed) return;
    if (this.ancestorWatchers.has(root)) return;
    const ancestor = await nearestExistingDirectory(dirname(root));
    if (
      !ancestor ||
      !this.watchEnabled ||
      this.disposed ||
      !this.isWatchedRoot(root)
    ) {
      return;
    }
    const relativeTarget = relative(ancestor, root);
    const targetSegment = relativeTarget.split(sep)[0];
    const notify = (
      _eventType: string,
      filename?: string | Buffer | null
    ): void => {
      if (filename !== undefined && filename !== null) {
        const name = String(filename);
        if (
          name !== targetSegment &&
          !name.startsWith(`${targetSegment}/`) &&
          !name.startsWith(`${targetSegment}${sep}`)
        ) {
          return;
        }
      }
      this.schedule();
      this.closeAncestor(root);
      void this.ensureWatched(root);
    };
    try {
      const watcher = watchFs(ancestor, notify);
      watcher.on("error", () => {
        this.closeAncestor(root, watcher);
        void this.watchAncestor(root);
      });
      if (!this.watchEnabled || this.disposed) {
        watcher.close();
        return;
      }
      this.ancestorWatchers.set(root, { watcher, path: ancestor });
      if (existsSync(root)) {
        this.closeAncestor(root, watcher);
        void this.ensureWatched(root);
      }
    } catch {
      return;
    }
  }

  private closeAncestor(root: string, expected?: FSWatcher): void {
    const current = this.ancestorWatchers.get(root);
    if (!current) return;
    if (expected && current.watcher !== expected) return;
    current.watcher.close();
    this.ancestorWatchers.delete(root);
  }

  private closeWatcher(root: string, expected?: FSWatcher): void {
    const current = this.watchers.get(root);
    if (!current) return;
    if (expected && current !== expected) return;
    current.close();
    this.watchers.delete(root);
  }

  private schedule(): void {
    if (this.disposed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.onChange?.();
    }, this.debounceMs);
  }

  private async dispose(): Promise<void> {
    this.disposed = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    for (const watcher of this.watchers.values()) watcher.close();
    this.watchers.clear();
    for (const entry of this.ancestorWatchers.values()) entry.watcher.close();
    this.ancestorWatchers.clear();
    this.onChange = undefined;
    await Promise.allSettled([...this.running]);
  }
}

async function isLink(path: string): Promise<boolean> {
  return lstat(path).then(
    (info) => info.isSymbolicLink(),
    () => false
  );
}

async function nearestExistingDirectory(start: string): Promise<string | undefined> {
  let current = resolve(start);
  for (;;) {
    try {
      if ((await stat(current)).isDirectory()) return current;
    } catch {
      // Keep walking toward the filesystem root.
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}
