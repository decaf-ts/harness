/**
 * @module harness-open-in-app/backend/services/OpenInAppService
 * @description Backend service of the open-in-app plugin.
 * @summary Discovers applications installed on the machine, serves their own
 * names and icon bytes, and launches a discovered application in a registered
 * workspace folder for loopback callers only. Every external dependency
 * (platform probes, filesystem, icon converter, launcher, workspace lookup) is
 * injectable through {@link OpenInAppService.configure} so tests drive it with
 * fixtures and never touch the host machine.
 */
import "reflect-metadata";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  DiscoveryFileSystem,
  DiscoveryProbes,
  DiscoveredApp,
  WindowsAppPathEntry,
} from "../discovery.js";
import {
  discoverApps,
  resolveDiscoveryProbes,
} from "../discovery.js";
import { resolveAppIcon } from "../icons.js";
import { buildLaunchSpec } from "../launch-spec.js";
import { launchDetached } from "../launcher.js";
import { decideOpenInAppAccess } from "../loopback.js";
import type {
  OpenInApp,
  OpenInAppsResponse,
  OpenInAppIcon,
  OpenInAppKind,
  OpenInAppLaunchPathRequest,
  OpenInAppLaunchResponse,
} from "../../shared/contracts.js";
import {
  OpenInAppForbiddenError,
  OpenInAppLaunchError,
  OpenInAppNotFoundError,
  OpenInAppValidationError,
} from "../../shared/errors.js";

/** Launch seam invoked once with the discovered command, argv and folder. */
export type OpenInAppLauncher = (
  command: string,
  args: readonly string[],
  cwd: string
) => Promise<void>;

/** Workspace lookup seam returning the folder path of a registered workspace. */
export type OpenInAppWorkspaceLookup = (
  workspaceId: string
) => Promise<{ path: string } | undefined>;

/** Injectable overrides used by tests and embedders. */
export interface OpenInAppServiceOptions {
  readonly platform?: NodeJS.Platform;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly homeDir?: string;
  readonly fs?: DiscoveryFileSystem;
  readonly resolveExecutable?: (name: string) => Promise<string | null>;
  readonly listAppPaths?: () => Promise<readonly WindowsAppPathEntry[]>;
  readonly convertIcns?: (path: string) => Promise<Uint8Array | null>;
  readonly launch?: OpenInAppLauncher;
  readonly workspaceLookup?: OpenInAppWorkspaceLookup;
}

/** Maximum supported workspace-relative path length of `launch-path`. */
const MAX_LAUNCH_PATH_LENGTH = 4096;

function validateWorkspacePath(path: unknown): string {
  if (typeof path !== "string" || path.length === 0) {
    throw new OpenInAppValidationError(
      "The launch-path request requires a non-empty path string"
    );
  }
  if (path.length > MAX_LAUNCH_PATH_LENGTH) {
    throw new OpenInAppValidationError(
      `The launch-path path must be at most ${MAX_LAUNCH_PATH_LENGTH} characters`
    );
  }
  if (path.includes("\0")) {
    throw new OpenInAppValidationError(
      "The launch-path path must not contain NUL"
    );
  }
  if (isAbsolute(path) || /^(?:\/|~|[A-Za-z]:|\\\\)/.test(path)) {
    throw new OpenInAppValidationError(
      "The launch-path path must be workspace-relative"
    );
  }
  if (path.split(/[\\/]/).some((segment) => segment === "..")) {
    throw new OpenInAppValidationError(
      "The launch-path path must not contain '..'"
    );
  }
  return path;
}

/**
 * @description Validate the launch-path request body
 * @summary Accepts exactly a JSON object with non-empty string `workspaceId`
 * and `appId` keys and a workspace-relative `path`: non-empty, at most 4096
 * characters, no NUL, not absolute (`/x`, `~/x`, `C:\x`) and no `..` segment.
 * Every other shape, key or path fails with an
 * {@link OpenInAppValidationError} (400).
 * @param {unknown} input - raw request body.
 * @return {OpenInAppLaunchPathRequest} the validated request.
 * @throws {OpenInAppValidationError} when the body or path is invalid.
 * @function validateLaunchPathBody
 */
export function validateLaunchPathBody(
  input: unknown
): OpenInAppLaunchPathRequest {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new OpenInAppValidationError(
      "The launch-path request must be a JSON object with workspaceId, appId and path"
    );
  }
  const record = input as Record<string, unknown>;
  const extra = Object.keys(record).filter(
    (key) =>
      key !== "workspaceId" && key !== "appId" && key !== "path"
  );
  if (extra.length) {
    throw new OpenInAppValidationError(
      `The launch-path request accepts only workspaceId, appId and path (unexpected: ${extra.join(
        ", "
      )})`
    );
  }
  if (
    typeof record["workspaceId"] !== "string" ||
    record["workspaceId"].trim().length === 0
  ) {
    throw new OpenInAppValidationError(
      "The launch-path request requires a non-empty workspaceId string"
    );
  }
  if (
    typeof record["appId"] !== "string" ||
    record["appId"].trim().length === 0
  ) {
    throw new OpenInAppValidationError(
      "The launch-path request requires a non-empty appId string"
    );
  }
  return {
    workspaceId: record["workspaceId"],
    appId: record["appId"],
    path: validateWorkspacePath(record["path"]),
  };
}

function insideRoot(root: string, target: string): boolean {
  const confined = relative(root, target);
  return (
    confined === "" ||
    (confined !== ".." &&
      !confined.startsWith(`..${sep}`) &&
      !isAbsolute(confined))
  );
}

function toPublicApp(app: DiscoveredApp): OpenInApp {
  return {
    id: app.id,
    name: app.name,
    kind: app.kind as OpenInAppKind,
    icon: app.iconPath
      ? `/open-in-app/apps/${encodeURIComponent(app.id)}/icon`
      : null,
  };
}

/**
 * @description Validate the launch request body
 * @summary Accepts exactly a JSON object with non-empty string `workspaceId`
 * and `appId` keys and rejects every other shape or key with a
 * {@link OpenInAppValidationError} (400).
 * @param {unknown} input - raw request body.
 * @return {{ workspaceId: string; appId: string }} the validated ids.
 * @throws {OpenInAppValidationError} when the body is malformed or has extra keys.
 * @function validateLaunchBody
 */
export function validateLaunchBody(input: unknown): {
  workspaceId: string;
  appId: string;
} {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new OpenInAppValidationError(
      "The launch request must be a JSON object with workspaceId and appId"
    );
  }
  const record = input as Record<string, unknown>;
  const extra = Object.keys(record).filter(
    (key) => key !== "workspaceId" && key !== "appId"
  );
  if (extra.length) {
    throw new OpenInAppValidationError(
      `The launch request accepts only workspaceId and appId (unexpected: ${extra.join(
        ", "
      )})`
    );
  }
  if (
    typeof record["workspaceId"] !== "string" ||
    record["workspaceId"].trim().length === 0
  ) {
    throw new OpenInAppValidationError(
      "The launch request requires a non-empty workspaceId string"
    );
  }
  if (typeof record["appId"] !== "string" || record["appId"].trim().length === 0) {
    throw new OpenInAppValidationError(
      "The launch request requires a non-empty appId string"
    );
  }
  return {
    workspaceId: record["workspaceId"],
    appId: record["appId"],
  };
}

/**
 * @description Open-in-app backend service
 * @summary Registered as `harness-open-in-app`. `apps()` lists the applications
 * discovered on the machine in menu order, `icon(id)` serves the discovered
 * app's own icon bytes, `launch(request, remoteAddress)` validates the
 * request, refuses non-loopback peers, resolves the workspace folder through
 * the workspace registry, re-discovers the app and spawns the detached launch
 * command, and `launchPath(request, remoteAddress)` does the same for one
 * workspace-relative path, confined to the workspace root. Every method
 * resolves `{ log, ctx }` through `logCtx(...)`.
 * @class OpenInAppService
 * @extends Service
 * @category Plugins
 * @example
 * ```ts
 * import { Service } from "@decaf-ts/core";
 * import type { OpenInAppService } from "@decaf-ts/harness-open-in-app";
 *
 * const openInApp = Service.get<OpenInAppService>("harness-open-in-app");
 * const { apps } = await openInApp.apps();
 * ```
 */
@service("harness-open-in-app")
export class OpenInAppService extends Service {
  private options: OpenInAppServiceOptions = {};

  constructor() {
    super();
  }

  /**
   * @description Replace the injectable seams used by this service
   * @param {OpenInAppServiceOptions} options - probe, launcher and lookup overrides.
   * @return {OpenInAppService} this service for chaining.
   * @method
   */
  configure(options: OpenInAppServiceOptions): OpenInAppService {
    this.options = { ...this.options, ...options };
    return this;
  }

  /**
   * @description Reset every injected seam to its default
   * @return {OpenInAppService} this service for chaining.
   * @method
   */
  reset(): OpenInAppService {
    this.options = {};
    return this;
  }

  private probes(): DiscoveryProbes {
    return {
      platform: this.options.platform,
      env: this.options.env,
      homeDir: this.options.homeDir,
      fs: this.options.fs,
      resolveExecutable: this.options.resolveExecutable,
      listAppPaths: this.options.listAppPaths,
      convertIcns: this.options.convertIcns,
    };
  }

  private async discover(): Promise<DiscoveredApp[]> {
    return discoverApps(this.probes());
  }

  /**
   * @description List the applications discovered on the machine
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<OpenInAppsResponse>} discovered apps in menu order with
   * only `{ id, name, kind, icon }`.
   * @method
   */
  async apps(
    ...args: MaybeContextualArg<any>
  ): Promise<OpenInAppsResponse> {
    const { log } = this.logCtx(args, this.apps);
    const discovered = await this.discover();
    const apps = discovered.map(toPublicApp);
    log.debug("Discovered open-in-app applications", { apps: apps.length });
    return { apps };
  }

  /**
   * @description Resolve the own icon of a discovered application
   * @param {string} id - discovered application id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<OpenInAppIcon>} icon bytes and content type.
   * @throws {OpenInAppNotFoundError} (404) for an unknown id or no resolvable icon.
   * @method
   */
  async icon(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<OpenInAppIcon> {
    const { log } = this.logCtx(args, this.icon);
    const discovered = await this.discover();
    const app = discovered.find((entry) => entry.id === id);
    if (!app) {
      throw new OpenInAppNotFoundError(
        `Unknown open-in-app application "${String(id)}"`
      );
    }
    const icon = await resolveAppIcon(app, this.probes());
    if (!icon) {
      throw new OpenInAppNotFoundError(
        `No icon is available for the open-in-app application "${app.name}"`
      );
    }
    log.debug("Resolved open-in-app icon", {
      app: app.id,
      contentType: icon.contentType,
    });
    return icon;
  }

  /**
   * @description Launch a discovered application in a workspace folder
   * @summary Refuses non-loopback peers with 403 before any workspace lookup,
   * validates the body with {@link validateLaunchBody}, resolves the workspace
   * folder, matches `appId` against the current discovery result, builds the
   * launch spec from the discovered entry and spawns it detached. A missing
   * folder or launcher failure becomes a 502 {@link OpenInAppLaunchError}
   * naming the application and the reason.
   * @param {unknown} request - raw request body (`{ workspaceId, appId }` only).
   * @param {string} [remoteAddress] - peer socket address of the caller.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<OpenInAppLaunchResponse>} `{ opened: true, appId, appName }`.
   * @throws {OpenInAppForbiddenError} (403) for a non-loopback or absent peer.
   * @throws {OpenInAppValidationError} (400) for an invalid body or unknown app.
   * @throws {OpenInAppNotFoundError} (404) for an unregistered workspace.
   * @throws {OpenInAppLaunchError} (502) when the folder is unavailable or the launch fails.
   * @method
   */
  async launch(
    request: unknown,
    remoteAddress: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<OpenInAppLaunchResponse> {
    const { log } = this.logCtx(args, this.launch);
    const access = decideOpenInAppAccess(remoteAddress);
    if (!access.allowed) {
      throw new OpenInAppForbiddenError(
        access.reason ?? "Opening applications is only allowed from the local machine"
      );
    }
    const { workspaceId, appId } = validateLaunchBody(request);
    const workspace = this.options.workspaceLookup
      ? await this.options.workspaceLookup(workspaceId)
      : await this.lookupWorkspace(workspaceId);
    if (!workspace || !workspace.path) {
      throw new OpenInAppNotFoundError(
        `Unknown workspace "${workspaceId}"`
      );
    }
    const discovered = await this.discover();
    const app = discovered.find((entry) => entry.id === appId);
    if (!app) {
      throw new OpenInAppValidationError(
        `The application "${appId}" is not available on this machine`
      );
    }
    const probes = resolveDiscoveryProbes(this.probes());
    if (!(await probes.fs.isDirectory(workspace.path))) {
      throw new OpenInAppLaunchError(
        `Failed to launch ${app.name}: the workspace folder is no longer available`
      );
    }
    const terminal =
      discovered.find(
        (entry) => entry.kind === "terminal" && entry.id !== app.id
      ) ?? null;
    const spec = buildLaunchSpec(app, workspace.path, { terminal });
    const launch =
      this.options.launch ??
      ((command: string, launchArgs: readonly string[], cwd: string) =>
        launchDetached(command, launchArgs, cwd));
    try {
      await launch(spec.command, spec.args, workspace.path);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new OpenInAppLaunchError(`Failed to launch ${app.name}: ${reason}`);
    }
    log.info("Launched discovered application", {
      app: app.id,
      appName: app.name,
      workspaceId,
    });
    return { opened: true, appId: app.id, appName: app.name };
  }

  /**
   * @description Launch a discovered application on one workspace path
   * @summary Refuses non-loopback peers with 403 before any lookup, validates
   * the exact `{ workspaceId, appId, path }` body with
   * {@link validateLaunchPathBody}, resolves the workspace folder, confines the
   * path: the workspace root and the entry's realpath must agree on the root
   * (a symlink leaving the workspace answers 403), a missing entry or unknown
   * workspace answers 404. After application discovery the canonical root and
   * target are re-resolved and compared with the first resolution right before
   * the launch spec is built, so an entry or kind swapped in between answers
   * 403. The launch spec substitutes the file's absolute path for
   * `%f`/`%F`/`%u`/`%U` and spawns the application with the workspace root
   * as working directory. The reply carries only ids and the application name.
   * @param {unknown} request - raw request body (`{ workspaceId, appId, path }` only).
   * @param {string} [remoteAddress] - peer socket address of the caller.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<OpenInAppLaunchResponse>} `{ opened: true, appId, appName }`.
   * @throws {OpenInAppForbiddenError} (403) for a non-loopback peer, an escaping path or a target that changed before launch.
   * @throws {OpenInAppValidationError} (400) for an invalid body, path or unknown app.
   * @throws {OpenInAppNotFoundError} (404) for an unknown workspace or missing entry.
   * @throws {OpenInAppLaunchError} (502) when the launch fails.
   * @method
   */
  async launchPath(
    request: unknown,
    remoteAddress: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<OpenInAppLaunchResponse> {
    const { log } = this.logCtx(args, this.launchPath);
    const access = decideOpenInAppAccess(remoteAddress);
    if (!access.allowed) {
      throw new OpenInAppForbiddenError(
        access.reason ?? "Opening applications is only allowed from the local machine"
      );
    }
    const { workspaceId, appId, path } = validateLaunchPathBody(request);
    const workspace = this.options.workspaceLookup
      ? await this.options.workspaceLookup(workspaceId)
      : await this.lookupWorkspace(workspaceId);
    if (!workspace || !workspace.path) {
      throw new OpenInAppNotFoundError(`Unknown workspace "${workspaceId}"`);
    }
    let canonicalRoot: string;
    try {
      canonicalRoot = await realpath(workspace.path);
    } catch {
      throw new OpenInAppNotFoundError(`Unknown workspace "${workspaceId}"`);
    }
    let canonical: string;
    try {
      canonical = await realpath(resolve(canonicalRoot, path));
    } catch {
      throw new OpenInAppNotFoundError(
        `The launch-path entry does not exist: ${path}`
      );
    }
    if (!insideRoot(canonicalRoot, canonical)) {
      throw new OpenInAppForbiddenError(
        "The launch-path path escapes the workspace"
      );
    }
    const info = await stat(canonical).catch(() => undefined);
    if (!info) {
      throw new OpenInAppNotFoundError(
        `The launch-path entry does not exist: ${path}`
      );
    }
    if (!info.isFile() && !info.isDirectory()) {
      throw new OpenInAppValidationError(
        "The launch-path entry must name a file or directory"
      );
    }
    const discovered = await this.discover();
    const app = discovered.find((entry) => entry.id === appId);
    if (!app) {
      throw new OpenInAppValidationError(
        `The application "${appId}" is not available on this machine`
      );
    }
    const terminal =
      discovered.find(
        (entry) => entry.kind === "terminal" && entry.id !== app.id
      ) ?? null;
    // Discovery reads desktop files and can take time; re-check the canonical
    // root and target right before the launch so a link swapped in between is
    // refused instead of passed to the external application.
    let confirmedRoot: string;
    let confirmedCanonical: string;
    try {
      confirmedRoot = await realpath(workspace.path);
      confirmedCanonical = await realpath(resolve(confirmedRoot, path));
    } catch {
      throw new OpenInAppNotFoundError(
        `The launch-path entry does not exist: ${path}`
      );
    }
    if (!insideRoot(confirmedRoot, confirmedCanonical)) {
      throw new OpenInAppForbiddenError(
        "The launch-path path escapes the workspace"
      );
    }
    const confirmedInfo = await stat(confirmedCanonical).catch(
      () => undefined
    );
    if (!confirmedInfo) {
      throw new OpenInAppNotFoundError(
        `The launch-path entry does not exist: ${path}`
      );
    }
    if (!confirmedInfo.isFile() && !confirmedInfo.isDirectory()) {
      throw new OpenInAppValidationError(
        "The launch-path entry must name a file or directory"
      );
    }
    if (
      confirmedRoot !== canonicalRoot ||
      confirmedCanonical !== canonical ||
      confirmedInfo.isDirectory() !== info.isDirectory()
    ) {
      throw new OpenInAppForbiddenError(
        "The launch-path entry changed before launch"
      );
    }
    const spec = buildLaunchSpec(app, canonicalRoot, {
      terminal,
      targetPath: confirmedCanonical,
    });
    const launch =
      this.options.launch ??
      ((command: string, launchArgs: readonly string[], cwd: string) =>
        launchDetached(command, launchArgs, cwd));
    try {
      await launch(spec.command, spec.args, canonicalRoot);
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new OpenInAppLaunchError(`Failed to launch ${app.name}: ${reason}`);
    }
    log.info("Launched discovered application on path", {
      app: app.id,
      appName: app.name,
      workspaceId,
      kind: info.isDirectory() ? "directory" : "file",
    });
    return { opened: true, appId: app.id, appName: app.name };
  }

  private async lookupWorkspace(
    workspaceId: string
  ): Promise<{ path: string } | undefined> {
    try {
      const registry = Service.get<any>("harness-workspace-registry");
      const view = (await registry.get(workspaceId)) as
        | { path: string }
        | undefined;
      return view ? { path: view.path } : undefined;
    } catch {
      return undefined;
    }
  }
}
