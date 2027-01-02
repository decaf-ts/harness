import { readdir, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { sep } from "node:path";
import {
  isFilesystemRoot,
  isForbiddenBaseWorkspaceRoot,
  isSameOrInside,
} from "../workspace/paths";
import { HarnessHomeError } from "./errors";
import {
  absolute,
  canonicalize,
  defaultChecks,
  errorCode,
  errorMessage,
  homeOf,
  registry,
  uniquePaths,
} from "./context";
import type {
  HarnessHomeChecks,
  HarnessHomeOptions,
  HarnessHomeValidationContext,
} from "./interfaces";

/**
 * @description Validate a candidate folder with the one rule set of choice and start
 * @summary Checks the candidate is not a protected location, not nested with
 * the folder in use, the default, the config folder or an earlier folder of
 * the record, is inside the allowed roots, and does not touch a workspace, the
 * server root or the persistence root. In choice mode it must also be new,
 * empty, or an earlier folder named by the record. Returns the canonical path.
 * @param {string} candidateInput - absolute candidate folder path.
 * @param {HarnessHomeValidationContext} context - roots and homes to check against.
 * @param {"choice"|"active"} [mode] - choice checks emptiness; active checks an existing folder.
 * @return {Promise<string>} the canonical candidate path.
 * @function validateHarnessHomeTarget
 * @category Home
 */
export async function validateHarnessHomeTarget(
  candidateInput: string,
  context: HarnessHomeValidationContext,
  mode: "choice" | "active" = "choice"
): Promise<string> {
  const candidate = await canonicalize(candidateInput);
  const earlier = context.history.includes(candidate);
  if (
    isFilesystemRoot(candidate) ||
    candidate.split(sep).filter(Boolean).length < 2
  ) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is a protected location`
    );
  }
  if (isForbiddenBaseWorkspaceRoot(candidate)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is a protected system or secret location`
    );
  }
  const configDir = await canonicalize(context.configDir);
  const defaultHome = await canonicalize(context.defaultHome);
  const active = await canonicalize(context.active);
  const history = await Promise.all(context.history.map((entry) => canonicalize(entry)));
  if (isSameOrInside(configDir, candidate)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_FORBIDDEN",
      `"${candidate}" is inside the config folder of the harness home`
    );
  }
  if (isSameOrInside(candidate, configDir)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NESTED",
      `"${candidate}" contains the config folder of the harness home`
    );
  }
  for (const place of uniquePaths([defaultHome, active, ...history])) {
    if (place === candidate) {
      if (place === defaultHome || earlier || place === active) continue;
    }
    if (isSameOrInside(place, candidate)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" is inside the folder "${place}"`
      );
    }
    if (isSameOrInside(candidate, place)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" contains the folder "${place}"`
      );
    }
  }
  const allowed = await Promise.all(context.allowedRoots.map((root) => canonicalize(root)));
  if (!allowed.some((root) => isSameOrInside(root, candidate))) {
    throw new HarnessHomeError(
      "HARNESS_HOME_NOT_ALLOWED",
      `"${candidate}" is outside the allowed folders`
    );
  }
  const blocked = uniquePaths([
    ...context.workspaces,
    context.serverRoot,
    context.persistenceRoot,
  ]);
  for (const folder of blocked) {
    if (!folder) continue;
    const canonicalFolder = await canonicalize(folder);
    if (isSameOrInside(canonicalFolder, candidate)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_INSIDE_WORKSPACE",
        `"${candidate}" is inside the workspace or server folder "${canonicalFolder}"`
      );
    }
    if (isSameOrInside(candidate, canonicalFolder)) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NESTED",
        `"${candidate}" contains the workspace or server folder "${canonicalFolder}"`
      );
    }
  }
  if (mode === "choice") {
    let info;
    try {
      info = await stat(candidate);
    } catch (error: unknown) {
      if (errorCode(error) === "ENOENT") return candidate;
      throw new HarnessHomeError(
        "HARNESS_HOME_COPY_FAILED",
        `Could not read "${candidate}": ${errorMessage(error)}`
      );
    }
    if (!info.isDirectory()) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NOT_EMPTY",
        `"${candidate}" is not a folder; choose a new or empty folder`
      );
    }
    const entries = await readdir(candidate);
    if (entries.length > 0 && !earlier) {
      throw new HarnessHomeError(
        "HARNESS_HOME_NOT_EMPTY",
        `"${candidate}" is not empty; choose a new or empty folder`
      );
    }
  }
  return candidate;
}
export async function checksOf(options?: HarnessHomeOptions): Promise<HarnessHomeChecks> {
  let allowedRoots: string[];
  if (options?.allowedRoots) {
    allowedRoots = await Promise.all(
      options.allowedRoots.map((root) =>
        canonicalize(absolute(root, homeOf(options)))
      )
    );
  } else {
    const service = registry(options);
    if (service && typeof service.allowedRootPaths === "function") {
      try {
        allowedRoots = await Promise.all(
          (await service.allowedRootPaths()).map((root) => canonicalize(root))
        );
      } catch {
        allowedRoots = await fallbackAllowedRoots(options);
      }
    } else {
      allowedRoots = await fallbackAllowedRoots(options);
    }
  }
  let workspaces: string[];
  if (options?.workspaces) {
    workspaces = await Promise.all(options.workspaces.map((root) => canonicalize(root)));
  } else {
    const service = registry(options);
    if (service) {
      try {
        workspaces = await Promise.all(
          (await service.list())
            .map((view) => view?.path)
            .filter((path): path is string => typeof path === "string" && path.length > 0)
            .map((path) => canonicalize(path))
        );
      } catch {
        workspaces = [];
      }
    } else {
      workspaces = [];
    }
  }
  const fallback = defaultChecks(options);
  return {
    allowedRoots: uniquePaths(allowedRoots),
    workspaces: uniquePaths(workspaces),
    serverRoot: await canonicalize(fallback.serverRoot),
    persistenceRoot: await canonicalize(fallback.persistenceRoot),
  };
}

async function fallbackAllowedRoots(
  options?: HarnessHomeOptions
): Promise<string[]> {
  const candidates = [process.cwd(), homeOf(options), tmpdir()];
  const roots: string[] = [];
  for (const root of candidates) {
    const real = await canonicalize(root);
    if (!isFilesystemRoot(real) && !roots.includes(real)) roots.push(real);
  }
  return roots;
}
