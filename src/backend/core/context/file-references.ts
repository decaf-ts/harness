import { readFile, realpath, stat } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { isPathInside, resolveWorkspacePath } from "../tools/FileSystemService";
import { byteLength } from "./instructions";
import type {
  FileReferenceLoadOptions,
  FileReferenceLoadResult,
  LoadedFileReference,
  RejectedFileReference,
} from "./types";

export const DEFAULT_FILE_REFERENCE_MAX_FILE_BYTES = 32_768;
export const DEFAULT_FILE_REFERENCE_MAX_FILES = 20;
export const DEFAULT_FILE_REFERENCE_MAX_TOTAL_BYTES = 262_144;

const REFERENCE_PATTERN = /(?:^|[\s([{])@([^\s)\]}>"'`]+)/g;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

export function extractFileReferences(text: string): string[] {
  const references: string[] = [];
  const seen = new Set<string>();
  for (const match of text.matchAll(REFERENCE_PATTERN)) {
    const raw = match[1].replace(TRAILING_PUNCTUATION, "");
    if (raw.length === 0 || seen.has(raw)) continue;
    seen.add(raw);
    references.push(raw);
  }
  return references;
}

export class FileReferenceLoader {
  private readonly workspaceRoot: string;
  private readonly maxFileBytes: number;
  private readonly maxFiles: number;
  private readonly maxTotalBytes: number;

  constructor(options: FileReferenceLoadOptions) {
    this.workspaceRoot = resolve(options.workspaceRoot);
    this.maxFileBytes =
      options.maxFileBytes ?? DEFAULT_FILE_REFERENCE_MAX_FILE_BYTES;
    this.maxFiles = options.maxFiles ?? DEFAULT_FILE_REFERENCE_MAX_FILES;
    this.maxTotalBytes =
      options.maxTotalBytes ?? DEFAULT_FILE_REFERENCE_MAX_TOTAL_BYTES;
  }

  extract(text: string): string[] {
    return extractFileReferences(text);
  }

  async load(
    input: string | readonly string[]
  ): Promise<FileReferenceLoadResult> {
    const references =
      typeof input === "string" ? extractFileReferences(input) : [...input];
    const loaded: LoadedFileReference[] = [];
    const rejected: RejectedFileReference[] = [];
    const seenPaths = new Set<string>();
    const seenContent = new Set<string>();
    let bytes = 0;

    for (const reference of references) {
      if (reference.length === 0) continue;
      if (reference.includes("\0")) {
        rejected.push({ reference, reason: "nul" });
        continue;
      }
      let target: string;
      try {
        target = resolveWorkspacePath(this.workspaceRoot, reference);
      } catch {
        rejected.push({ reference, reason: "escape" });
        continue;
      }
      let real: string;
      try {
        real = await realpath(target);
      } catch {
        rejected.push({ reference, reason: "missing" });
        continue;
      }
      if (!isPathInside(this.workspaceRoot, real)) {
        rejected.push({ reference, reason: "escape" });
        continue;
      }
      let info;
      try {
        info = await stat(real);
      } catch {
        rejected.push({ reference, reason: "missing" });
        continue;
      }
      if (!info.isFile()) {
        rejected.push({ reference, reason: "not-file" });
        continue;
      }
      if (info.size > this.maxFileBytes) {
        rejected.push({ reference, reason: "oversize" });
        continue;
      }
      if (seenPaths.has(real)) continue;
      if (loaded.length >= this.maxFiles) {
        rejected.push({ reference, reason: "limit" });
        continue;
      }
      let content: string;
      try {
        content = await readFile(real, "utf8");
      } catch {
        rejected.push({ reference, reason: "missing" });
        continue;
      }
      const trimmed = content.trim();
      if (seenContent.has(trimmed)) continue;
      const size = byteLength(content);
      if (bytes + size > this.maxTotalBytes) {
        rejected.push({ reference, reason: "limit" });
        continue;
      }
      seenPaths.add(real);
      seenContent.add(trimmed);
      bytes += size;
      loaded.push({
        reference,
        path: relative(this.workspaceRoot, real).split(sep).join("/"),
        absolutePath: real,
        content,
        bytes: size,
        truncated: false,
      });
    }
    return { references: loaded, rejected, bytes };
  }

  render(result: FileReferenceLoadResult): string {
    return result.references
      .map(
        (entry) =>
          `File reference ${entry.path} (${entry.bytes} bytes)\n\n${entry.content}`
      )
      .join("\n\n");
  }
}
