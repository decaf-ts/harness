import { constants as fsConstants, promises as fs } from "node:fs";
import { join } from "node:path";
import { TextDecoder } from "node:util";
import type { FileHandle } from "node:fs/promises";
import type {
  CreatorPolicyDecision,
  CreatorSourceFile,
} from "./types.js";

const PROTECTED_PLUGIN_NAMES = new Set([
  "@decaf-ts/harness",
  "@decaf-ts/harness-core",
  "@decaf-ts/harness-creator",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-evals",
  "@decaf-ts/harness-audit",
  "@decaf-ts/harness-sandbox-bwrap",
  "harness",
  "harness-core",
  "harness-creator",
  "harness-terminal",
  "harness-evals",
  "harness-audit",
  "harness-sandbox-bwrap",
  "creator",
  "terminal",
  "evals",
  "audit",
  "sandbox-bwrap",
  "guard",
  "approval-broker",
  "secrets",
  "loader",
  "harness-loader",
]);

const PROTECTED_PLUGIN_PATTERNS = [
  /^(?:@decaf-ts\/)?(?:harness-)?(?:creator|terminal|evals?|audit|sandbox-bwrap|guard|approval(?:-broker)?|secrets?|credentials?|loader)$/i,
];

/**
 * @description Paths and folders of the host harness that a proposal may not touch
 * @summary Each pattern must match at least one file of the repository
 * (`creator-policy-patterns.test.ts` proves it), so a rename of a protected
 * file cannot leave the policy guarding a path that does not exist.
 * @const PROTECTED_PATH_PATTERNS
 */
export const PROTECTED_PATH_PATTERNS: RegExp[] = [
  /(^|\/)plugins\/(?:creator|terminal|evals?|audit|sandbox-bwrap)(\/|$)/i,
  /(^|\/)(?:guard|approval|approvals|approval-broker|secrets?|secret-store|credentials?|evaluator|evaluation|evals?|audit|redaction|creator-policy|harness-core|loader|plugin-loader)(\/|\.|$)/i,
  /(^|\/)src\/backend\/core\/tools\/(?:pipeline|SandboxPolicy)\.ts$/i,
  /(^|\/)src\/shared\/errors\.ts$/i,
  /(^|\/)src\/backend\/plugins\/PluginLoaderService\.ts$/i,
  /(^|\/)src\/backend\/plugins\/types\.ts$/i,
  /(^|\/)src\/backend\/core\/interaction\//i,
  /(^|\/)src\/backend\/core\/credentials\//i,
  /(^|\/)harness-plugin-sdk\//i,
  /(^|\/)src\/backend\/(?:server|sdk|acp|cli)(\/|\.|$)/i,
];

const PROTECTED_IMPORT_PATTERNS: RegExp[] = [
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*|require\.resolve\s*\(\s*|import\.meta\.resolve\s*\(\s*|export\s+[^"'`;]*?\s+from\s+|export\s*\*\s*from\s+|import\s+)["'`][^"'`]*(?:guard|approval(?:-broker)?|secrets?|credentials?|evaluator|evals?|audit|redaction|plugin-loader|PluginLoader|SandboxPolicy|creator-policy|harness-core|core\/tools\/pipeline)[^"'`]*["'`]/i,
  /(?:from\s+|import\s*\(\s*|require\s*\(\s*|require\.resolve\s*\(\s*|import\.meta\.resolve\s*\(\s*|export\s+[^"'`;]*?\s+from\s+|export\s*\*\s*from\s+|import\s+)["'`]@decaf-ts\/harness(?:\/[^"'`]*)?["'`]/i,
  /\bHARNESS__GUARD\b/,
];

const MAX_SCAN_BYTES = 200_000;

function pluginViolations(pluginName: string): string[] {
  const normalized = pluginName.trim().toLowerCase();
  if (
    PROTECTED_PLUGIN_NAMES.has(normalized) ||
    PROTECTED_PLUGIN_PATTERNS.some((pattern) => pattern.test(normalized))
  ) {
    return [`protected plugin target "${normalized}"`];
  }
  return [];
}

function isSafeRelativePath(path: string): boolean {
  const normalized = path.replace(/\\/g, "/");
  return (
    Boolean(normalized) &&
    !normalized.startsWith("/") &&
    !/^[A-Za-z]:/.test(normalized) &&
    !normalized.includes("\0") &&
    !normalized
      .split("/")
      .some((segment) => !segment || segment === "." || segment === "..")
  );
}

function pathViolations(path: string): string[] {
  const normalized = path.replace(/\\/g, "/");
  const violations: string[] = [];
  if (!isSafeRelativePath(path)) {
    violations.push(`unsafe path "${normalized}"`);
  }
  if (PROTECTED_PATH_PATTERNS.some((pattern) => pattern.test(normalized))) {
    violations.push(`protected path "${normalized}"`);
  }
  return violations;
}

function contentViolations(path: string, content: string): string[] {
  if (PROTECTED_IMPORT_PATTERNS.some((pattern) => pattern.test(content))) {
    return [`protected reference in "${path}"`];
  }
  return [];
}

async function readPolicyText(
  directory: string,
  relativePath: string
): Promise<{ content?: string; violation?: string }> {
  const full = join(directory, ...relativePath.split("/"));
  let info;
  try {
    info = await fs.lstat(full);
  } catch {
    return { violation: `unreadable file "${relativePath}"` };
  }
  if (info.isSymbolicLink() || !info.isFile()) {
    return { violation: `unsupported entry "${relativePath}"` };
  }
  if (info.size > MAX_SCAN_BYTES) {
    return { violation: `oversized file "${relativePath}"` };
  }
  let handle: FileHandle;
  try {
    handle = await fs.open(full, fsConstants.O_RDONLY | fsConstants.O_NOFOLLOW);
  } catch {
    return { violation: `unreadable file "${relativePath}"` };
  }
  try {
    const opened = await handle.stat();
    if (!opened.isFile()) {
      return { violation: `unsupported entry "${relativePath}"` };
    }
    if (opened.size > MAX_SCAN_BYTES) {
      return { violation: `oversized file "${relativePath}"` };
    }
    const buffer = await handle.readFile();
    if (buffer.length > MAX_SCAN_BYTES) {
      return { violation: `oversized file "${relativePath}"` };
    }
    if (buffer.includes(0)) {
      return { violation: `unsupported file "${relativePath}"` };
    }
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      return { violation: `unsupported file "${relativePath}"` };
    }
    return { content };
  } catch {
    return { violation: `unreadable file "${relativePath}"` };
  } finally {
    await handle.close();
  }
}

/**
 * @description Evaluates a creator proposal against protected plugin/path/import rules
 * @param {object} input Target plugin name, optional inline source files, or a directory with file paths.
 * @return {Promise<CreatorPolicyDecision>} Sorted violations and inspected file count.
 * @function evaluateCreatorPolicy
 * @memberOf module:harness-creator
 * @category Plugins
 */
export async function evaluateCreatorPolicy(input: {
  pluginName: string;
  sourceFiles?: ReadonlyArray<CreatorSourceFile>;
  directory?: string;
  files?: ReadonlyArray<string>;
}): Promise<CreatorPolicyDecision> {
  const violations = new Set<string>(pluginViolations(input.pluginName));
  let checkedFiles = 0;
  if (input.sourceFiles) {
    for (const file of input.sourceFiles) {
      checkedFiles += 1;
      for (const violation of pathViolations(file.path)) {
        violations.add(violation);
      }
      if (typeof file.content !== "string") {
        violations.add(`unsupported file "${file.path}"`);
        continue;
      }
      if (Buffer.byteLength(file.content, "utf8") > MAX_SCAN_BYTES) {
        violations.add(`oversized file "${file.path}"`);
        continue;
      }
      if (file.content.includes("\0")) {
        violations.add(`unsupported file "${file.path}"`);
        continue;
      }
      for (const violation of contentViolations(file.path, file.content)) {
        violations.add(violation);
      }
    }
  } else if (input.directory) {
    if (!Array.isArray(input.files)) {
      violations.add("missing file list for directory policy scan");
    } else {
      for (const relativePath of input.files) {
        checkedFiles += 1;
        for (const violation of pathViolations(relativePath)) {
          violations.add(violation);
        }
        if (!isSafeRelativePath(relativePath)) continue;
        const result = await readPolicyText(input.directory, relativePath);
        if (result.violation) {
          violations.add(result.violation);
          continue;
        }
        for (const violation of contentViolations(
          relativePath,
          result.content ?? ""
        )) {
          violations.add(violation);
        }
      }
    }
  }
  return {
    allowed: violations.size === 0,
    violations: [...violations].sort(),
    checkedFiles,
  };
}
