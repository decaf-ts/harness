import { readlink, realpath, stat } from "node:fs/promises";
import { basename, dirname, join, parse, resolve, sep } from "node:path";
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

/** Links followed to find where a path leads, so that a loop of links ends. */
const MAX_LINKS = 40;

/** What `readlink` answers for an entry that is missing or is not a link. */
const NOT_A_LINK: ReadonlySet<string | undefined> = new Set([
  "ENOENT",
  "ENOTDIR",
  "EINVAL",
  "UNKNOWN",
]);

/**
 * `target` with every link on the way followed, also one that leads to nothing.
 * One segment at a time, because a `..` after a link leaves the folder the link
 * leads to, not the one it is written in.
 */
async function followLinks(target: string): Promise<string> {
  const segments = (path: string): string[] =>
    path.split(sep === "\\" ? /[\\/]/ : sep);
  const { root } = parse(target);
  const pending = segments(target.slice(root.length));
  let current = root;
  let links = 0;
  while (pending.length) {
    const segment = pending.shift();
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      current = dirname(current);
      continue;
    }
    const entry = join(current, segment);
    let link: string;
    try {
      link = await readlink(entry);
    } catch (error: unknown) {
      if (!NOT_A_LINK.has((error as NodeJS.ErrnoException)?.code)) {
        throw denied("workspace-write", `"${entry}" could not be resolved`);
      }
      current = entry;
      continue;
    }
    links += 1;
    if (links > MAX_LINKS) {
      throw denied("workspace-write", `"${target}" goes through too many links`);
    }
    const linkRoot = parse(link).root;
    if (linkRoot) current = resolve(current, linkRoot);
    pending.unshift(...segments(link.slice(linkRoot.length)));
  }
  return current;
}

/** Where a write to `target` lands, whether or not that place exists yet. */
async function realTarget(target: string): Promise<string> {
  const whole = await realpath(target).catch(() => undefined);
  if (whole !== undefined) return whole;
  let current = await followLinks(resolve(target));
  const missing: string[] = [];
  for (;;) {
    try {
      return resolve(await realpath(current), ...missing);
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolve(current, ...missing);
      missing.unshift(basename(current));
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

/** Why `workspace-write` refuses one target; `outside` when only a link takes it out. */
async function refusalOf(
  policy: SandboxExecutionPolicy,
  target: SandboxWriteTarget
): Promise<{ error: HarnessError; outside?: string } | undefined> {
  const roots = [
    policy.workspaceRoot,
    ...(policy.additionalWritableRoots ?? []),
  ];
  const reason = `${target.subject} resolves outside the writable workspace`;
  if (!roots.some((root) => isPathInside(root, target.path))) {
    return { error: denied("workspace-write", reason) };
  }
  const real = await realTarget(target.path);
  // The server's data stays out of reach, unless the writable root itself
  // sits inside it.
  const data = await isSandboxData(policy, real);
  const realRoots = await Promise.all(roots.map(realTarget));
  if (!realRoots.some((root) => isPathInside(root, real))) {
    return {
      error: new FileSystemError(
        "FS_PATH_ESCAPE",
        `${sandboxDenialMarker("workspace-write")} ${reason}`,
        { path: target.path, root: policy.workspaceRoot },
        403
      ),
      ...(data ? {} : { outside: real }),
    };
  }
  return data
    ? {
        error: denied(
          "workspace-write",
          `${target.subject} is data of the server and is not writable`
        ),
      }
    : undefined;
}

/**
 * @description What to do about a write before anybody is asked
 * @summary Only for `workspace-write` and a path inside the writable roots. A
 * link that leads out of them gives the real place, to show and to approve. Data
 * of the server and a loop of links give the refusal, so that nobody is asked to
 * allow what the tool refuses. Every other write is left to the tool.
 * @param {SandboxExecutionPolicy} policy - the resolved policy.
 * @param {SandboxWriteTarget} target - path the tool was given.
 * @returns {Promise<object | undefined>} `outside`, `refusal` or `undefined`.
 * @function judgeLinkedWrite
 * @category Tools
 */
export async function judgeLinkedWrite(
  policy: SandboxExecutionPolicy,
  target: SandboxWriteTarget
): Promise<{ outside: string } | { refusal: string } | undefined> {
  const roots = [policy.workspaceRoot, ...(policy.additionalWritableRoots ?? [])];
  if (
    policy.mode !== "workspace-write" ||
    !roots.some((root) => isPathInside(root, target.path))
  ) {
    return undefined;
  }
  try {
    const refused = await refusalOf(policy, target);
    if (!refused) return undefined;
    return refused.outside === undefined
      ? { refusal: refused.error.message }
      : { outside: refused.outside };
  } catch (error: unknown) {
    return { refusal: error instanceof Error ? error.message : String(error) };
  }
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
 * @param {string} [approved] - real path outside the workspace the user allowed
 * for this call, from {@link ToolExecutionContext.writeGrant}. Each target must
 * still lead exactly there.
 * @returns {Promise<string | undefined>} `approved` when the write has to go
 * there instead of to the path the tool was given.
 * @throws {HarnessError} with `SANDBOX_DENIED` (403).
 * @throws {FileSystemError} `FS_PATH_ESCAPE` (403) when a link leads out.
 * @function assertSandboxWrite
 * @category Tools
 */
export async function assertSandboxWrite(
  sandbox: SandboxPolicyResolver | undefined,
  request: SandboxWriteRequest,
  targets?: ReadonlyArray<SandboxWriteTarget>,
  approved?: string
): Promise<string | undefined> {
  const resolver = resolveConfiguredSandbox(sandbox);
  if (!resolver) return undefined;
  const policy = resolver.resolve({
    sessionId: request.sessionId,
    workspaceRoot: request.workspaceRoot,
  });
  // An approved place stays the only one, also when the mode was widened meanwhile.
  if (policy.mode === "danger-full-access" && approved === undefined) {
    return undefined;
  }
  if (policy.mode === "read-only") {
    const subject = targets?.[0]?.subject ?? "the workspace";
    throw denied("read-only", `${subject} is not writable in read-only mode`);
  }
  if (!targets) {
    throw denied("workspace-write", "the write targets could not be determined");
  }
  for (const target of targets) {
    const refusal = await refusalOf(policy, target);
    if (approved === undefined) {
      if (refusal) throw refusal.error;
    } else if (refusal?.outside !== approved) {
      throw denied(
        "workspace-write",
        `${target.subject} no longer leads to the place that was approved; nothing was written`
      );
    }
  }
  return approved;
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
