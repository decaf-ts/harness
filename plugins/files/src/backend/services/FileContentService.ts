import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { access, open, rename, stat, unlink, type FileHandle } from "node:fs/promises";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  FilesConflictError,
  FilesForbiddenError,
  FilesUnprocessableError,
  FilesUnsupportedContentError,
  FilesValidationError,
} from "../../shared/errors";
import {
  dominantEol,
  WORKSPACE_FILES_EDITABLE_MAX_BYTES,
  WORKSPACE_FILES_PAGE_BYTES,
  type WorkspaceFilesContent,
  type WorkspaceFilesEncoding,
  type WorkspaceFilesEol,
  type WorkspaceFilesPage,
  type WorkspaceFilesSaveResult,
} from "../../shared/workspace-files";
import {
  relativeSegments,
  withFile,
  type ConfinedFolder,
  type ConfinedSeams,
} from "../confined-files";
import { decodeAs, decodeText, encodeText, unitWidth } from "../text-encoding";
import { resolveRegisteredWorkspaceRoot } from "../workspace-root";

/** Bytes read from the start of a large file to learn its encoding. */
const SNIFF_BYTES = 65536;

/** Test seams of {@link FileContentService}. */
export interface FileContentSeams extends ConfinedSeams {
  /** Invoked after the temporary file is written, before it replaces the target. */
  readonly beforeRename?: () => void | Promise<void>;
}

const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

function eolOf(text: string): WorkspaceFilesEol {
  const lines = text.split("\n").length - 1;
  const crlf = text.split("\r\n").length - 1;
  if (crlf === 0) return "lf";
  return crlf === lines ? "crlf" : "mixed";
}

/** True when encoding the decoded text gives the same bytes, so a save is lossless. */
function roundTrips(bytes: Buffer, content: string, encoding: WorkspaceFilesEncoding): boolean {
  try {
    return encodeText(content, encoding).equals(bytes);
  } catch {
    return false;
  }
}

async function openFile(folder: ConfinedFolder, name: string): Promise<FileHandle> {
  const handle = await open(
    folder.at(name),
    fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0)
  );
  if ((await handle.stat()).isFile()) return handle;
  await handle.close();
  throw new FilesValidationError("The path must name a file");
}

async function writable(folder: ConfinedFolder, name: string): Promise<boolean> {
  try {
    // A save replaces the file, so both the file and its folder must allow it.
    await access(folder.at(name), fsConstants.W_OK);
    await access(folder.at("."), fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * @description Read, page and save workspace text with a version
 * @summary Registered as `harness-files-content`. `version` is the SHA-256 of
 * the bytes on disk; a save writes a temporary sibling and renames it over the
 * file only while that version still holds, keeping encoding, byte order mark,
 * line ending, mode and, when allowed, owner. Text is never logged.
 * @class FileContentService
 * @extends Service
 * @category Plugins
 */
@service("harness-files-content")
export class FileContentService extends Service {
  private seams: FileContentSeams = {};
  /** Saves of one file run one at a time. */
  private readonly queue = new Map<string, Promise<unknown>>();

  constructor() {
    super();
  }

  /**
   * @description Set the test seams
   * @param {FileContentSeams} [seams] - empty to clear them.
   * @returns {FileContentService} this service.
   */
  configure(seams: FileContentSeams = {}): FileContentService {
    this.seams = seams;
    return this;
  }

  /**
   * @description Read one file with its version and format
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesContent>} `text`, `binary` or `too-large`.
   * @throws {FilesValidationError} (400) bad path or a folder.
   * @throws {FilesForbiddenError} (403) outside the workspace.
   * @throws {FilesNotFoundError} (404) no such file.
   */
  async content(
    workspaceId: string,
    path: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesContent> {
    const { log } = (await this.logCtx(args, "content", true)).for(this.content);
    const segments = relativeSegments(path);
    const shown = segments.join("/");
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    const result = await withFile<WorkspaceFilesContent>(
      root,
      segments,
      async (folder, name) => {
        const handle = await openFile(folder, name);
        try {
          const { size } = await handle.stat();
          const canWrite = await writable(folder, name);
          if (size > WORKSPACE_FILES_EDITABLE_MAX_BYTES) {
            return { path: shown, kind: "too-large", version: "", size, writable: canWrite };
          }
          const bytes = await handle.readFile();
          const version = sha256(bytes);
          const decoded = decodeText(bytes);
          if (!decoded) {
            return { path: shown, kind: "binary", version, size, writable: canWrite };
          }
          const { content, encoding } = decoded;
          return {
            path: shown,
            kind: "text",
            content,
            version,
            encoding,
            eol: eolOf(content),
            size,
            writable: canWrite && roundTrips(bytes, content, encoding),
          };
        } finally {
          await handle.close();
        }
      },
      this.seams
    );
    log.info("Read workspace file", { workspaceId, path: shown, size: result.size });
    return result;
  }

  /**
   * @description Read one page of a large text file
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file.
   * @param {unknown} offset - byte offset, a `nextOffset` of the page before.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesPage>} at most 131072 bytes, cut after a line break.
   * @throws {FilesValidationError} (400) for a bad offset, a folder or a binary file.
   * @throws {FilesForbiddenError} (403) outside the workspace.
   * @throws {FilesNotFoundError} (404) no such file.
   */
  async page(
    workspaceId: string,
    path: unknown,
    offset: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesPage> {
    await this.logCtx(args, "page", true);
    const segments = relativeSegments(path);
    if (offset !== undefined && !(typeof offset === "string" && /^\d{1,15}$/.test(offset))) {
      throw new FilesValidationError("The offset must be a byte position");
    }
    const start = Number(offset ?? 0);
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    return withFile<WorkspaceFilesPage>(
      root,
      segments,
      async (folder, name) => {
        const handle = await openFile(folder, name);
        try {
          const { size } = await handle.stat();
          const read = async (at: number, length: number): Promise<Buffer> => {
            const buffer = Buffer.alloc(Math.max(0, Math.min(length, size - at)));
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, at);
            return buffer.subarray(0, bytesRead);
          };
          const head = decodeText(await read(0, SNIFF_BYTES), size > SNIFF_BYTES);
          if (!head) throw new FilesValidationError("The file is not text");
          let bytes = await read(start, WORKSPACE_FILES_PAGE_BYTES);
          if (start + bytes.length < size) bytes = bytes.subarray(0, pageCut(bytes, head.encoding));
          const nextOffset = Math.min(size, start + bytes.length);
          // Only the first page holds the byte order mark. Byte oriented
          // encodings are detected again per page.
          let { encoding } = head;
          let text: string;
          const piece =
            start === 0 || unitWidth(encoding) === 1 ? decodeText(bytes, true) : null;
          if (piece && (start === 0 || unitWidth(piece.encoding) === 1)) {
            text = piece.content;
            if (unitWidth(encoding) === 1 && start > 0) encoding = piece.encoding;
          } else text = decodeAs(bytes, encoding);
          return { text, offset: start, nextOffset, eof: nextOffset >= size, size, encoding };
        } finally {
          await handle.close();
        }
      },
      this.seams
    );
  }

  /**
   * @description Replace the text of a file read as `version`
   * @param {string} workspaceId - registered workspace id.
   * @param {unknown} path - workspace-relative file.
   * @param {unknown} version - SHA-256 returned by the read.
   * @param {Buffer} body - the new text in UTF-8.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<WorkspaceFilesSaveResult>} the new version and format.
   * @throws {FilesValidationError} (400) no version, bad path or bytes that are not UTF-8.
   * @throws {FilesForbiddenError} (403) outside the workspace or not writable.
   * @throws {FilesConflictError} (409) the file changed since it was read.
   * @throws {FilesUnsupportedContentError} (415) the file on disk is not text.
   * @throws {FilesUnprocessableError} (422) the encoding cannot hold the text.
   */
  async save(
    workspaceId: string,
    path: unknown,
    version: unknown,
    body: Buffer,
    ...args: MaybeContextualArg<any>
  ): Promise<WorkspaceFilesSaveResult> {
    const { log } = (await this.logCtx(args, "save", true)).for(this.save);
    const segments = relativeSegments(path);
    const shown = segments.join("/");
    if (typeof version !== "string" || !/^[0-9a-f]{64}$/.test(version)) {
      throw new FilesValidationError("A save requires the version of the read");
    }
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body);
    } catch {
      throw new FilesValidationError("The text must be sent in UTF-8");
    }
    const root = await resolveRegisteredWorkspaceRoot(workspaceId);
    const result = await withFile(
      root,
      segments,
      (folder, name) =>
        this.serial(`${folder.canonical}/${name}`, () =>
          this.replace(folder, name, shown, version, text)
        ),
      this.seams
    );
    log.info("Saved workspace file", { workspaceId, path: shown, size: result.size });
    return result;
  }

  private serial<T>(key: string, work: () => Promise<T>): Promise<T> {
    const next = (this.queue.get(key) ?? Promise.resolve()).then(work);
    const settled = next.then(
      () => undefined,
      () => undefined
    );
    this.queue.set(key, settled);
    void settled.then(() => {
      if (this.queue.get(key) === settled) this.queue.delete(key);
    });
    return next;
  }

  private async replace(
    folder: ConfinedFolder,
    name: string,
    path: string,
    version: string,
    text: string
  ): Promise<WorkspaceFilesSaveResult> {
    const conflict = () => new FilesConflictError(`The file changed on disk: ${path}`);
    const handle = await openFile(folder, name);
    let info: Awaited<ReturnType<FileHandle["stat"]>>;
    let bytes: Buffer;
    try {
      info = await handle.stat();
      if (info.size > WORKSPACE_FILES_EDITABLE_MAX_BYTES) throw conflict();
      bytes = await handle.readFile();
    } finally {
      await handle.close();
    }
    if (sha256(bytes) !== version) throw conflict();
    const current = decodeText(bytes);
    if (!current || !roundTrips(bytes, current.content, current.encoding)) {
      throw new FilesUnsupportedContentError(`Not a text file that can be saved: ${path}`);
    }
    if (!(await writable(folder, name))) {
      throw new FilesForbiddenError(`The file is read-only: ${path}`);
    }
    const eol = dominantEol(current.content);
    const lines = text.replace(/\r\n/g, "\n");
    let next: Buffer;
    try {
      next = encodeText(eol === "crlf" ? lines.replace(/\n/g, "\r\n") : lines, current.encoding);
    } catch (error: unknown) {
      if (!(error instanceof RangeError)) throw error;
      throw new FilesUnprocessableError(
        `The text has a character ${current.encoding} cannot hold: ${path}`
      );
    }
    const temporary = folder.at(`.dcf-save-${randomUUID()}.tmp`);
    try {
      const out = await open(
        temporary,
        fsConstants.O_WRONLY |
          fsConstants.O_CREAT |
          fsConstants.O_EXCL |
          (fsConstants.O_NOFOLLOW ?? 0),
        0o600
      );
      try {
        await out.writeFile(next);
        // Owner first: changing it clears the set-id bits of the mode.
        await out.chown(Number(info.uid), Number(info.gid)).catch(() => undefined);
        await out.chmod(Number(info.mode) & 0o7777);
        await out.sync();
      } finally {
        await out.close();
      }
      await this.seams.beforeRename?.();
      const now = await stat(folder.at(name)).catch(() => undefined);
      if (!now || now.ino !== info.ino || now.size !== info.size || now.mtimeMs !== info.mtimeMs) {
        throw conflict();
      }
      await rename(temporary, folder.at(name));
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
    return { path, version: sha256(next), size: next.length, encoding: current.encoding, eol };
  }
}

/** Where a page that is not the last one ends: after its last line break. */
function pageCut(bytes: Buffer, encoding: WorkspaceFilesEncoding): number {
  const width = unitWidth(encoding);
  const low = encoding.includes("be") ? width - 1 : 0;
  const whole = bytes.length - (bytes.length % width);
  for (let at = whole - width; at >= 0; at -= width) {
    if (bytes[at + low] !== 0x0a) continue;
    if (width === 1 || bytes.subarray(at, at + width).filter((b) => b === 0).length === width - 1) {
      return at + width;
    }
  }
  // A line longer than a page: cut between characters.
  // ponytail: a GBK character may be split here; track lead bytes if it shows up.
  let end = whole;
  if (encoding.startsWith("utf8")) {
    let start = end - 1;
    while (start > 0 && (bytes[start] & 0xc0) === 0x80) start--;
    const lead = bytes[start];
    const size = lead >= 0xf0 ? 4 : lead >= 0xe0 ? 3 : lead >= 0xc0 ? 2 : 1;
    if (start + size > end) end = start;
  }
  return end > 0 ? end : bytes.length;
}
