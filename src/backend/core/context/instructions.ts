import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { Logging } from "@decaf-ts/logging";
import type { Session } from "../../../shared/session/models";
import { resolveHarnessHome } from "../config";
import { isPathInside } from "../tools/FileSystemService";
import {
  INSTRUCTION_SECTION_ORDER_BASE,
  INSTRUCTION_SECTION_ORDER_STEP,
  orderInstructionFiles,
} from "./precedence";
import type {
  InstructionFile,
  InstructionLoadOptions,
  InstructionLoadResult,
  InstructionPrecedence,
  InstructionSection,
} from "./types";

export const DEFAULT_INSTRUCTION_MAX_BYTES = 65_536;
export const DEFAULT_INSTRUCTION_MAX_SOURCE_BYTES = 1_048_576;
export const DEFAULT_PROJECT_ROOT_MARKERS = [".git"];
export const DEFAULT_INSTRUCTION_FILE_CANDIDATES = ["AGENTS.md", "CLAUDE.md"];
export const DEFAULT_LOCAL_INSTRUCTION_FILE_CANDIDATES = [
  "AGENTS.local.md",
  "CLAUDE.local.md",
];

const log = Logging.for("HarnessContextInstructions");

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder("utf-8");

export function byteLength(text: string): number {
  return ENCODER.encode(text).length;
}

export function truncateUtf8(text: string, maxBytes: number): string {
  if (maxBytes <= 0) return "";
  const encoded = ENCODER.encode(text);
  if (encoded.length <= maxBytes) return text;
  return DECODER.decode(encoded.slice(0, maxBytes));
}

function isMissingPathError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "ENOENT" || code === "ENOTDIR";
}

/** Reads one instruction file; one that exists and cannot be read is added to `unreadable` and skipped. */
async function readInstructionFile(
  path: string,
  maxBytes: number,
  unreadable: string[]
): Promise<{ content: string; bytes: number; truncated: boolean } | undefined> {
  let buffer: Buffer;
  try {
    if (!(await stat(path)).isFile()) return undefined;
    buffer = await readFile(path);
  } catch (error: unknown) {
    if (!isMissingPathError(error)) {
      unreadable.push(
        `"${path}" (${(error as NodeJS.ErrnoException)?.code ?? String(error)})`
      );
    }
    return undefined;
  }
  if (buffer.length > maxBytes) {
    const content = truncateUtf8(buffer.toString("utf8"), maxBytes);
    return { content, bytes: byteLength(content), truncated: true };
  }
  const content = buffer.toString("utf8");
  return { content, bytes: buffer.length, truncated: false };
}

function toDisplayPath(
  absolutePath: string,
  workspaceRoot: string,
  homeDir: string
): string {
  if (isPathInside(workspaceRoot, absolutePath)) {
    const rel = relative(workspaceRoot, absolutePath);
    return rel.split(sep).join("/");
  }
  if (isPathInside(homeDir, absolutePath)) {
    return `~/${relative(homeDir, absolutePath).split(sep).join("/")}`;
  }
  return absolutePath.split(sep).join("/");
}

function depthOf(projectRoot: string, directory: string): number {
  const rel = relative(projectRoot, directory);
  if (rel.length === 0) return 0;
  return rel.split(sep).filter(Boolean).length;
}

function mergeCandidates(
  base: readonly string[],
  local: readonly string[]
): string[] {
  return [...base, ...local];
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error: unknown) {
    if (isMissingPathError(error)) return false;
    throw error;
  }
}

async function findProjectRoot(
  cwd: string,
  workspaceRoot: string,
  markers: readonly string[]
): Promise<string> {
  let current = cwd;
  while (isPathInside(workspaceRoot, current)) {
    for (const marker of markers) {
      if (await pathExists(join(current, marker))) return current;
    }
    if (current === workspaceRoot) break;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return workspaceRoot;
}

function ancestorChain(projectRoot: string, cwd: string): string[] {
  const chain: string[] = [];
  let current = cwd;
  while (isPathInside(projectRoot, current)) {
    chain.push(current);
    if (current === projectRoot) break;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  if (chain.length === 0 || chain[chain.length - 1] !== projectRoot) {
    chain.push(projectRoot);
  }
  return chain.reverse();
}

function projectPrecedence(
  directory: string,
  projectRoot: string,
  cwd: string
): InstructionPrecedence {
  if (directory === projectRoot) return "project-root";
  if (directory === cwd) return "project-cwd";
  return "project-ancestor";
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug.slice(0, 60) : "instructions";
}

interface CandidateGroup {
  group: string;
  entries: InstructionFile[];
}

export class InstructionContextLoader {
  private readonly options: Required<
    Omit<
      InstructionLoadOptions,
      "cwd" | "workspaceRoot" | "homeDir" | "userGlobalDirectories"
    >
  > & {
    workspaceRoot: string;
    cwd?: string;
    homeDir: string;
    userGlobalDirectories: string[];
  };

  constructor(options: InstructionLoadOptions) {
    const workspaceRoot = resolve(options.workspaceRoot);
    const homeDir = options.homeDir ?? homedir();
    this.options = {
      workspaceRoot,
      cwd: options.cwd ? resolve(options.cwd) : undefined,
      homeDir,
      userGlobalDirectories:
        options.userGlobalDirectories ??
        [resolveHarnessHome(), join(homeDir, ".agents")],
      maxBytes: options.maxBytes ?? DEFAULT_INSTRUCTION_MAX_BYTES,
      maxSourceBytes:
        options.maxSourceBytes ?? DEFAULT_INSTRUCTION_MAX_SOURCE_BYTES,
      projectRootMarkers:
        options.projectRootMarkers ?? DEFAULT_PROJECT_ROOT_MARKERS,
      instructionFileCandidates:
        options.instructionFileCandidates ??
        DEFAULT_INSTRUCTION_FILE_CANDIDATES,
      localInstructionFileCandidates:
        options.localInstructionFileCandidates ??
        DEFAULT_LOCAL_INSTRUCTION_FILE_CANDIDATES,
      includeUserGlobal: options.includeUserGlobal ?? true,
    };
  }

  async discover(): Promise<{
    cwd: string;
    projectRoot: string;
    files: InstructionFile[];
  }> {
    const workspaceRoot = this.options.workspaceRoot;
    let cwd = this.options.cwd ?? workspaceRoot;
    if (!isPathInside(workspaceRoot, cwd)) cwd = workspaceRoot;
    const projectRoot = await findProjectRoot(
      cwd,
      workspaceRoot,
      this.options.projectRootMarkers
    );

    const unreadable: string[] = [];
    const groups: CandidateGroup[] = [];
    if (this.options.includeUserGlobal) {
      const userGlobal: InstructionFile[] = [];
      for (let index = 0; index < this.options.userGlobalDirectories.length; index += 1) {
        const directory = resolve(this.options.userGlobalDirectories[index]);
        for (const candidate of this.options.instructionFileCandidates) {
          const absolutePath = join(directory, candidate);
          const read = await readInstructionFile(
            absolutePath,
            this.options.maxSourceBytes,
            unreadable
          );
          if (!read) continue;
          userGlobal.push({
            absolutePath,
            displayPath: toDisplayPath(absolutePath, workspaceRoot, this.options.homeDir),
            scope: "user-global",
            precedence: "user-global",
            depth: 0,
            candidate: index,
            content: read.content,
            bytes: read.bytes,
            truncated: read.truncated,
          });
        }
      }
      if (userGlobal.length > 0) {
        groups.push({ group: "user-global", entries: userGlobal });
      }
    }

    const candidates = mergeCandidates(
      this.options.instructionFileCandidates,
      this.options.localInstructionFileCandidates
    );
    for (const directory of ancestorChain(projectRoot, cwd)) {
      const entries: InstructionFile[] = [];
      for (let index = 0; index < candidates.length; index += 1) {
        const absolutePath = join(directory, candidates[index]);
        const read = await readInstructionFile(
          absolutePath,
          this.options.maxSourceBytes,
          unreadable
        );
        if (!read) continue;
        entries.push({
          absolutePath,
          displayPath: toDisplayPath(absolutePath, workspaceRoot, this.options.homeDir),
          scope:
            directory === projectRoot
              ? "."
              : relative(projectRoot, directory).split(sep).join("/"),
          precedence: projectPrecedence(directory, projectRoot, cwd),
          depth: depthOf(projectRoot, directory),
          candidate: index,
          content: read.content,
          bytes: read.bytes,
          truncated: read.truncated,
        });
      }
      if (entries.length > 0) {
        groups.push({ group: `project:${directory}`, entries });
      }
    }

    if (unreadable.length > 0) {
      log.warn(
        `Skipped instruction files that cannot be read: ${unreadable.join(", ")}`
      );
    }

    const deduped: InstructionFile[] = [];
    for (const group of groups) {
      const seen = new Set<string>();
      for (const entry of group.entries) {
        const key = entry.content.trim();
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(entry);
      }
    }
    return { cwd, projectRoot, files: orderInstructionFiles(deduped) };
  }

  renderSections(
    files: readonly InstructionFile[],
    maxBytes: number
  ): {
    sections: InstructionSection[];
    included: InstructionFile[];
    omitted: string[];
    truncated: string[];
    bytes: number;
  } {
    if (maxBytes <= 0 || files.length === 0) {
      return {
        sections: [],
        included: [],
        omitted: files.map((file) => file.displayPath),
        truncated: [],
        bytes: 0,
      };
    }
    const blockOf = (file: InstructionFile, content: string): string =>
      `Instructions from ${file.displayPath}\n\n${content}`;
    const included: InstructionFile[] = [];
    const truncated: string[] = [];
    let total = 0;
    for (let index = files.length - 1; index >= 0; index -= 1) {
      const file = files[index];
      const content = file.content;
      let block = blockOf(file, content);
      let blockBytes = byteLength(block);
      let entry = file;
      if (total + blockBytes > maxBytes) {
        const fallback = blockOf(file, "");
        const headerBytes = byteLength(fallback);
        const remaining = maxBytes - total - headerBytes;
        if (remaining <= 0) break;
        const clipped = truncateUtf8(content, remaining);
        entry = { ...file, content: clipped, bytes: byteLength(clipped), truncated: true };
        block = blockOf(entry, entry.content);
        blockBytes = byteLength(block);
        truncated.push(file.displayPath);
      }
      included.push(entry);
      total += blockBytes;
    }
    included.reverse();
    const includedPaths = new Set(included.map((file) => file.displayPath));
    const omitted = files
      .map((file) => file.displayPath)
      .filter((path) => !includedPaths.has(path));
    const sections: InstructionSection[] = included.map((file, index) => ({
      name: `harness:context:instructions:${String(index).padStart(2, "0")}:${slugify(
        file.displayPath
      )}`,
      order: INSTRUCTION_SECTION_ORDER_BASE + index * INSTRUCTION_SECTION_ORDER_STEP,
      text: blockOf(file, file.content),
      interpolate: false,
    }));
    return { sections, included, omitted, truncated, bytes: total };
  }

  async load(): Promise<InstructionLoadResult> {
    const { cwd, projectRoot, files } = await this.discover();
    const rendered = this.renderSections(files, this.options.maxBytes);
    return {
      cwd,
      projectRoot,
      files: rendered.included,
      sections: rendered.sections,
      omitted: rendered.omitted,
      truncated: rendered.truncated,
      bytes: rendered.bytes,
    };
  }
}

/**
 * @description Inputs for {@link conversationInstructionLoader}
 * @summary Supplies the server folder used when a conversation has none, the
 * optional resolver of a conversation's workspace folder, and the remaining
 * instruction discovery options. An absent `folderOf` or an `undefined` result
 * keeps the server folder and `cwd` as the loading root.
 * @interface ConversationInstructionOptions
 * @category Context
 */
export interface ConversationInstructionOptions {
  /** Server folder used when the conversation has no workspace folder. */
  workspaceRoot: string;
  /** Server working directory for the fallback load; defaults to `workspaceRoot`. */
  cwd?: string;
  /** Resolves the workspace folder of a conversation, or `undefined` when it has none. */
  folderOf?: (session: Session) => Promise<string | undefined>;
  /** Remaining instruction discovery options. */
  instruction?: Omit<InstructionLoadOptions, "workspaceRoot" | "cwd">;
}

/**
 * @description Loads the instruction files of one conversation's folder
 * @summary Resolves the conversation's folder through `folderOf` and loads the
 * instruction files fresh on every call, so a changed file reaches the next
 * turn. A conversation without a workspace, or no conversation at all, uses
 * the server folder as before. A folder that cannot be resolved or read logs
 * one warning and returns no instruction files instead of failing the caller; a
 * file that cannot be read is skipped with one warning.
 * @typedef {function(Session=): Promise<InstructionLoadResult>} ConversationInstructionLoader
 * @category Context
 */
export type ConversationInstructionLoader = (
  session?: Session
) => Promise<InstructionLoadResult>;

function emptyInstructionLoad(folder: string): InstructionLoadResult {
  return {
    cwd: folder,
    projectRoot: folder,
    files: [],
    sections: [],
    omitted: [],
    truncated: [],
    bytes: 0,
  };
}

/**
 * @description Resolve the instruction folder of one conversation
 * @summary Calls the optional conversation folder resolver; a failure logs one
 * warning and marks the resolution failed so callers return no instructions.
 * @param {Session} session - conversation whose folder is resolved.
 * @param {function(Session): Promise<string|undefined>} [folderOf] - folder resolver.
 * @return {Promise<{folder?: string; failed: boolean}>} resolved folder and failure flag.
 * @function resolveConversationFolder
 * @category Context
 */
export async function resolveConversationFolder(
  session: Session,
  folderOf?: (session: Session) => Promise<string | undefined>
): Promise<{ folder?: string; failed: boolean }> {
  if (!folderOf) return { failed: false };
  try {
    return { folder: await folderOf(session), failed: false };
  } catch (error: unknown) {
    log.warn(
      `Could not resolve the instruction folder of conversation "${
        session?.sessionId ?? ""
      }": ${error instanceof Error ? error.message : String(error)}`
    );
    return { failed: true };
  }
}

/**
 * @description Load instructions from an already resolved conversation folder
 * @summary Constructs a fresh {@link InstructionContextLoader} for the folder,
 * falling back to the server folder when `folder` is undefined. Files that
 * cannot be read are skipped with one warning and the others stay; a folder
 * that cannot be read logs one warning and returns no instructions.
 * @param {ConversationInstructionOptions} options - server fallback and discovery options.
 * @param {string|undefined} folder - resolved conversation folder, if any.
 * @return {Promise<InstructionLoadResult>} loaded instruction files and sections.
 * @function loadConversationInstructions
 * @category Context
 */
export async function loadConversationInstructions(
  options: ConversationInstructionOptions,
  folder: string | undefined
): Promise<InstructionLoadResult> {
  const fallbackFolder = options.cwd ?? options.workspaceRoot;
  const root = folder ?? options.workspaceRoot;
  const cwd = folder ?? options.cwd;
  try {
    const loader = new InstructionContextLoader({
      ...(options.instruction ?? {}),
      workspaceRoot: root,
      ...(cwd === undefined ? {} : { cwd }),
    });
    return await loader.load();
  } catch (error: unknown) {
    log.warn(
      `Could not load instructions from folder "${
        folder ?? fallbackFolder
      }": ${error instanceof Error ? error.message : String(error)}`
    );
    return emptyInstructionLoad(folder ?? fallbackFolder);
  }
}

/**
 * @description Build the one loader of instructions for a conversation's folder
 * @summary Prompt sections and the session info box both call the returned
 * function so they list the same files. Each call constructs a fresh
 * {@link InstructionContextLoader}, so concurrent conversations never share
 * state and no cache survives a turn.
 * @param {ConversationInstructionOptions} options - server fallback, folder resolver and discovery options.
 * @return {ConversationInstructionLoader} loads the instruction files for one conversation.
 * @function conversationInstructionLoader
 * @category Context
 */
export function conversationInstructionLoader(
  options: ConversationInstructionOptions
): ConversationInstructionLoader {
  const fallbackFolder = options.cwd ?? options.workspaceRoot;
  return async (session?: Session): Promise<InstructionLoadResult> => {
    if (!session) return loadConversationInstructions(options, undefined);
    const resolved = await resolveConversationFolder(session, options.folderOf);
    if (resolved.failed) return emptyInstructionLoad(fallbackFolder);
    return loadConversationInstructions(options, resolved.folder);
  };
}
