import { realpath, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { HarnessError } from "../../../shared/errors";
import { FileSystemError, isPathInside } from "./FileSystemService";
import {
  resolveConfiguredSandbox,
  sandboxDenialMarker,
  type SandboxExecutionPolicy,
  type SandboxMode,
  type SandboxPolicyResolver,
} from "./SandboxPolicy";

/**
 * @description The session whose sandbox decides one write
 * @interface SandboxWriteRequest
 * @category Tools
 */
export interface SandboxWriteRequest {
  sessionId?: string;
  workspaceRoot: string;
}

/**
 * @description One path a tool is about to write, move or delete
 * @interface SandboxWriteTarget
 * @category Tools
 */
export interface SandboxWriteTarget {
  /** Absolute path. */
  path: string;
  /** Text naming the target in the denial. */
  subject: string;
}

function denied(mode: SandboxMode, reason: string): HarnessError {
  return new HarnessError(
    `${sandboxDenialMarker(mode)} ${reason}`,
    "SANDBOX_DENIED",
    403
  );
}

/** Real path of `target`, resolving the links of its nearest existing ancestor. */
async function realTarget(target: string): Promise<string> {
  let current = resolve(target);
  const missing: string[] = [];
  for (;;) {
    try {
      return resolve(await realpath(current), ...missing);
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolve(target);
      missing.unshift(current.slice(parent.length).replace(/^[\\/]/, ""));
      current = parent;
    }
  }
}

/**
 * @description Whether a path is data of the server
 * @summary What the path and its links resolve to is inside a `protectedRoots`
 * folder, and no writable root nested inside that folder holds it. It says
 * nothing about the sandbox mode: the caller decides what a mode does with it.
 * @param {SandboxExecutionPolicy} policy - the resolved policy.
 * @param {string} path - absolute path of the target.
 * @returns {Promise<boolean>} true when a confined mode must not write it.
 * @function isSandboxData
 * @category Tools
 */
export async function isSandboxData(
  policy: Pick<
    SandboxExecutionPolicy,
    "workspaceRoot" | "additionalWritableRoots" | "protectedRoots"
  >,
  path: string
): Promise<boolean> {
  const roots = await Promise.all(
    [policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])].map(realTarget)
  );
  const kept = await Promise.all((policy.protectedRoots ?? []).map(realTarget));
  const real = await realTarget(path);
  return kept.some(
    (data) =>
      isPathInside(data, real) &&
      !roots.some(
        (root) => root !== data && isPathInside(data, root) && isPathInside(root, real)
      )
  );
}

/**
 * @description The single sandbox decision of every tool that changes files
 * @summary Called before anything is written, with every target of the call, so
 * a multi-file operation is refused whole. `read-only` refuses even with no
 * target; `workspace-write` requires each target, and what its links resolve to,
 * inside the writable roots and outside the data of the server
 * (`protectedRoots`); `danger-full-access` and an unconfigured sandbox
 * allow. Without `targets` (the tool cannot tell what it would touch) a confined
 * mode refuses.
 * @param {SandboxPolicyResolver | undefined} sandbox - the tool's resolver;
 * the configured `harness-sandbox-policy` singleton when omitted.
 * @param {SandboxWriteRequest} request - session and workspace of the call.
 * @param {SandboxWriteTarget[]} [targets] - everything the call would change.
 * @returns {Promise<void>} resolves when the write is allowed.
 * @throws {HarnessError} with `SANDBOX_DENIED` (403).
 * @throws {FileSystemError} `FS_PATH_ESCAPE` (403) when a link leads out.
 * @function assertSandboxWrite
 * @category Tools
 */
export async function assertSandboxWrite(
  sandbox: SandboxPolicyResolver | undefined,
  request: SandboxWriteRequest,
  targets?: ReadonlyArray<SandboxWriteTarget>
): Promise<void> {
  const resolver = resolveConfiguredSandbox(sandbox);
  if (!resolver) return;
  const policy = resolver.resolve({
    sessionId: request.sessionId,
    workspaceRoot: request.workspaceRoot,
  });
  if (policy.mode === "danger-full-access") return;
  if (policy.mode === "read-only") {
    const subject = targets?.[0]?.subject ?? "the workspace";
    throw denied("read-only", `${subject} is not writable in read-only mode`);
  }
  if (!targets) {
    throw denied("workspace-write", "the write targets could not be determined");
  }
  const roots = [
    policy.workspaceRoot,
    ...(policy.additionalWritableRoots ?? []),
  ];
  const realRoots = await Promise.all(roots.map(realTarget));
  for (const target of targets) {
    const outside = `${target.subject} resolves outside the writable workspace`;
    if (!roots.some((root) => isPathInside(root, target.path))) {
      throw denied("workspace-write", outside);
    }
    const real = await realTarget(target.path);
    if (!realRoots.some((root) => isPathInside(root, real))) {
      throw new FileSystemError(
        "FS_PATH_ESCAPE",
        `${sandboxDenialMarker("workspace-write")} ${outside}`,
        { path: target.path, root: policy.workspaceRoot },
        403
      );
    }
    // The server's data stays out of reach, unless the writable root itself
    // sits inside it.
    if (await isSandboxData(policy, target.path)) {
      throw denied(
        "workspace-write",
        `${target.subject} is data of the server and is not writable`
      );
    }
  }
}

/**
 * @description Sandbox decision for a working directory a tool would create
 * @summary A directory that already exists is not a write. A missing one is
 * checked with {@link assertSandboxWrite} before `mkdir`.
 * @param {SandboxPolicyResolver | undefined} sandbox - the tool's resolver.
 * @param {SandboxWriteRequest} request - session and workspace of the call.
 * @param {string} target - absolute directory requested by the call.
 * @returns {Promise<void>} resolves when the directory may be used.
 * @throws {HarnessError} with `SANDBOX_DENIED` (403).
 * @function assertSandboxMkdir
 * @category Tools
 */
export async function assertSandboxMkdir(
  sandbox: SandboxPolicyResolver | undefined,
  request: SandboxWriteRequest,
  target: string
): Promise<void> {
  const exists = await stat(target).then(
    () => true,
    () => false
  );
  if (exists) return;
  await assertSandboxWrite(sandbox, request, [
    { path: target, subject: `"${target}"` },
  ]);
}
