import { watch as watchFs, type FSWatcher } from "node:fs";
import { access, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import {
  SKILL_LAYERS,
  SkillError,
  type SkillCandidate,
  type SkillContent,
  type SkillLayer,
  type SkillProvider,
} from "./SkillRegistryService.js";

/**
 * @description Configuration for the filesystem skill provider
 * @summary Overrides the default roots per layer and controls watching. Roots
 * are checked in array order; the first root of a layer is the write target.
 * `projectRoots` and `userRoots` replace the defaults from
 * {@link defaultSkillRoots}; `customRoots` defaults to no roots.
 * @interface SkillFsProviderConfig
 * @category Skills
 */
export interface SkillFsProviderConfig {
  /** Workspace used to derive default project and user roots. */
  workspaceRoot?: string;
  /** Project-layer roots; defaults to `<workspaceRoot>/harness/.harness/skills`. */
  projectRoots?: string[];
  /** Custom-layer roots; defaults to an empty list. */
  customRoots?: string[];
  /** User-layer roots; defaults to `~/.decaf-harness/skills`. */
  userRoots?: string[];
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
 * @description Compute the default project and user skill roots
 * @summary The project root is `<workspaceRoot>/harness/.harness/skills` and
 * the user root is `<homedir>/.decaf-harness/skills`. The workspace root is
 * resolved to an absolute path; `process.cwd()` is used when omitted.
 * @param {string} [workspaceRoot] - workspace root used for the project skill directory.
 * @return {Object} an object with `project` and `user` root arrays.
 * @function defaultSkillRoots
 * @category Skills
 */
export function defaultSkillRoots(workspaceRoot: string = process.cwd()): {
  project: string[];
  user: string[];
} {
  return {
    project: [join(resolve(workspaceRoot), "harness", ".harness", "skills")],
    user: [join(homedir(), ".decaf-harness", "skills")],
  };
}

interface ParsedSkill {
  name: string;
  description: string;
  content: string;
}

function parseFrontmatter(raw: string): {
  data: Record<string, string>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---")) {
    return { data: {}, body: normalized };
  }
  const end = normalized.indexOf("\n---", 3);
  if (end < 0) return { data: {}, body: normalized };
  const header = normalized.slice(3, end).split("\n");
  const data: Record<string, string> = {};
  for (const line of header) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const value = line
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (key) data[key] = value;
  }
  return { data, body: normalized.slice(end + 4).replace(/^\n+/, "") };
}

function firstParagraph(body: string): string {
  for (const line of body.split("\n")) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    return text.slice(0, 300);
  }
  return "";
}

function parseSkillFile(raw: string, fallbackName: string): ParsedSkill {
  const { data, body } = parseFrontmatter(raw);
  return {
    name: data.name || fallbackName,
    description: data.description || firstParagraph(body),
    content: body,
  };
}

/**
 * @description Filesystem-backed skill provider
 * @summary Reads skills from project, custom, and user roots. A skill is either
 * a directory containing `SKILL.md` or a top-level `*.md` file; optional YAML
 * frontmatter supplies `name` and `description`, with the directory or file
 * name as the name fallback and the first non-heading body line (truncated to
 * 300 characters) as the description fallback.
 *
 * `save` writes `<root>/<name>/SKILL.md` under the first configured root of the
 * requested layer and schedules a change notification. When watching is
 * enabled, roots that already exist are watched recursively (falling back to a
 * non-recursive watch) and changes are debounced before invoking the callback.
 * @class SkillFsProvider
 * @category Skills
 * @implements SkillProvider
 * @example
 * ```typescript
 * const provider = new SkillFsProvider({ watch: false });
 * const candidates = await provider.discover();
 * const skill = await provider.load(candidates[0].name);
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
  private readonly watchEnabled: boolean;
  private readonly debounceMs: number;
  private readonly watchers = new Map<string, FSWatcher>();
  private readonly ancestorWatchers = new Map<
    string,
    { watcher: FSWatcher; path: string }
  >();
  private onChange?: () => void;
  private timer?: ReturnType<typeof setTimeout>;
  private disposed = false;

  /**
   * @description Create a filesystem skill provider
   * @summary Resolves roots and watch settings, applying defaults for omitted
   * fields. The constructor performs no filesystem access and starts no
   * watchers; use {@link watch} to begin watching.
   * @param {SkillFsProviderConfig} [config] - root overrides and watch settings.
   * @category Skills
   */
  constructor(config: SkillFsProviderConfig = {}) {
    const defaults = defaultSkillRoots(config.workspaceRoot);
    this.roots = {
      project: config.projectRoots ?? defaults.project,
      custom: config.customRoots ?? [],
      user: config.userRoots ?? defaults.user,
    };
    this.watchEnabled = config.watch ?? DEFAULT_SKILL_FS_CONFIG.watch;
    this.debounceMs = config.debounceMs ?? DEFAULT_SKILL_FS_CONFIG.debounceMs;
  }

  /**
   * @description Discover skills across every configured root and layer
   * @summary Scans roots in layer order, reading `SKILL.md` from skill
   * directories and standalone `*.md` files. Missing roots are skipped; a root
   * that exists but cannot be read aborts discovery. Entries that fail the
   * existence check are skipped individually.
   * @return {Promise<Array<SkillCandidate>>} candidates with name, description, layer, and path.
   * @throws {SkillError} with `SKILL_ROOT_ERROR` when a skill root cannot be read for a reason other than `ENOENT`.
   * @category Skills
   */
  async discover(): Promise<SkillCandidate[]> {
    const candidates: SkillCandidate[] = [];
    for (const layer of SKILL_LAYERS) {
      for (const root of this.roots[layer]) {
        let entries;
        try {
          entries = await readdir(root, { withFileTypes: true });
        } catch (error: unknown) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
          throw new SkillError(
            `Failed to read skill root "${root}": ${
              error instanceof Error ? error.message : String(error)
            }`,
            "SKILL_ROOT_ERROR"
          );
        }
        for (const entry of entries) {
          const path = entry.isDirectory()
            ? join(root, entry.name, "SKILL.md")
            : entry.isFile() && entry.name.endsWith(".md")
            ? join(root, entry.name)
            : undefined;
          if (!path) continue;
          try {
            await access(path);
          } catch {
            continue;
          }
          const raw = await readFile(path, "utf8");
          const fallbackName = entry.isDirectory()
            ? entry.name
            : basename(entry.name, ".md");
          const parsed = parseSkillFile(raw, fallbackName);
          candidates.push({
            name: parsed.name,
            description: parsed.description,
            source: layer,
            path,
          });
        }
      }
    }
    return candidates;
  }

  /**
   * @description Load one skill's content from the filesystem
   * @summary Re-discovers all candidates and selects the first candidate with
   * the requested name, so the provider's own layer order determines the match.
   * The file is read again and re-parsed; the returned entry uses the requested
   * name and carries the parsed body as `content`.
   * @param {string} name - the skill name to load.
   * @return {Promise<SkillContent | undefined>} the skill content, or `undefined` when no candidate matches.
   * @category Skills
   */
  async load(name: string): Promise<SkillContent | undefined> {
    const candidates = await this.discover();
    const candidate = candidates.find((entry) => entry.name === name);
    if (!candidate?.path) return undefined;
    const raw = await readFile(candidate.path, "utf8");
    const fallbackName = basename(candidate.path) === "SKILL.md"
      ? basename(join(candidate.path, ".."))
      : basename(candidate.path, ".md");
    const parsed = parseSkillFile(raw, fallbackName);
    return {
      ...candidate,
      name,
      content: parsed.content,
    };
  }

  /**
   * @description Write a skill into the first root of a layer
   * @summary Creates `<root>/<name>` if needed, writes the raw content to
   * `SKILL.md`, starts watching that root when watching is enabled, and
   * schedules a debounced change notification. Other roots of the same layer are
   * not written.
   * @param {string} name - the skill name; used as the directory name.
   * @param {string} content - the skill file content, including optional frontmatter.
   * @param {SkillLayer} layer - the layer whose first root receives the file.
   * @return {Promise<void>} resolves after the file and directory are written.
   * @throws {SkillError} with `SKILL_SAVE_UNAVAILABLE` (501) when the layer has no configured root.
   * @category Skills
   */
  async save(
    name: string,
    content: string,
    layer: SkillLayer
  ): Promise<void> {
    const root = this.roots[layer][0];
    if (!root) {
      throw new SkillError(
        `No filesystem root is configured for the "${layer}" skill layer`,
        "SKILL_SAVE_UNAVAILABLE",
        501
      );
    }
    const directory = join(root, name);
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "SKILL.md"), content, "utf8");
    void this.ensureWatched(root);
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
    const inside = SKILL_LAYERS.some((layer) =>
      this.roots[layer].some((root) => isInside(root, target))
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
  watch(onChange: () => void): () => void {
    this.onChange = onChange;
    if (this.watchEnabled) {
      for (const layer of SKILL_LAYERS) {
        for (const root of this.roots[layer]) {
          void this.ensureWatched(root);
        }
      }
    }
    return () => this.dispose();
  }

  private async ensureWatched(root: string): Promise<void> {
    if (!this.watchEnabled || this.disposed || this.watchers.has(root)) return;
    let isDirectory: boolean;
    try {
      isDirectory = (await stat(root)).isDirectory();
    } catch {
      isDirectory = false;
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
      this.watchers.set(root, watcher);
    } catch {
      try {
        const watcher = watchFs(root, notify);
        watcher.on("error", () => {
          this.closeWatcher(root, watcher);
          void this.ensureWatched(root);
        });
        this.watchers.set(root, watcher);
      } catch {
        await this.watchAncestor(root);
      }
    }
  }

  private async watchAncestor(root: string): Promise<void> {
    if (!this.watchEnabled || this.disposed) return;
    if (this.ancestorWatchers.has(root)) return;
    const ancestor = await nearestExistingDirectory(dirname(root));
    if (!ancestor) return;
    const notify = (): void => {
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
      this.ancestorWatchers.set(root, { watcher, path: ancestor });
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

  private dispose(): void {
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
  }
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

function isInside(root: string, target: string): boolean {
  const relationship = relative(resolve(root), resolve(target));
  return (
    relationship.length === 0 ||
    (!relationship.startsWith("..") && !isAbsolute(relationship))
  );
}
