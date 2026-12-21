/**
 * @module harness-open-with/backend/services/OpenWithService
 * @description Backend service of the open-with plugin.
 * @summary Discovers applications installed on the machine, serves their own
 * names and icon bytes, and launches a discovered application in a registered
 * workspace folder for loopback callers only. Every external dependency
 * (platform probes, filesystem, icon converter, launcher, workspace lookup) is
 * injectable through {@link OpenWithService.configure} so tests drive it with
 * fixtures and never touch the host machine.
 */
import "reflect-metadata";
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
import { decideOpenWithAccess } from "../loopback.js";
import type {
  OpenWithApp,
  OpenWithAppsResponse,
  OpenWithIcon,
  OpenWithKind,
  OpenWithLaunchResponse,
} from "../../shared/contracts.js";
import {
  OpenWithForbiddenError,
  OpenWithLaunchError,
  OpenWithNotFoundError,
  OpenWithValidationError,
} from "../../shared/errors.js";

/** Launch seam invoked once with the discovered command, argv and folder. */
export type OpenWithLauncher = (
  command: string,
  args: readonly string[],
  cwd: string
) => Promise<void>;

/** Workspace lookup seam returning the folder path of a registered workspace. */
export type OpenWithWorkspaceLookup = (
  workspaceId: string
) => Promise<{ path: string } | undefined>;

/** Injectable overrides used by tests and embedders. */
export interface OpenWithServiceOptions {
  readonly platform?: NodeJS.Platform;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly homeDir?: string;
  readonly fs?: DiscoveryFileSystem;
  readonly resolveExecutable?: (name: string) => Promise<string | null>;
  readonly listAppPaths?: () => Promise<readonly WindowsAppPathEntry[]>;
  readonly convertIcns?: (path: string) => Promise<Uint8Array | null>;
  readonly launch?: OpenWithLauncher;
  readonly workspaceLookup?: OpenWithWorkspaceLookup;
}

function toPublicApp(app: DiscoveredApp): OpenWithApp {
  return {
    id: app.id,
    name: app.name,
    kind: app.kind as OpenWithKind,
    icon: app.iconPath
      ? `/open-with/apps/${encodeURIComponent(app.id)}/icon`
      : null,
  };
}

/**
 * @description Validate the launch request body
 * @summary Accepts exactly a JSON object with non-empty string `workspaceId`
 * and `appId` keys and rejects every other shape or key with a
 * {@link OpenWithValidationError} (400).
 * @param {unknown} input - raw request body.
 * @return {{ workspaceId: string; appId: string }} the validated ids.
 * @throws {OpenWithValidationError} when the body is malformed or has extra keys.
 * @function validateLaunchBody
 */
export function validateLaunchBody(input: unknown): {
  workspaceId: string;
  appId: string;
} {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new OpenWithValidationError(
      "The launch request must be a JSON object with workspaceId and appId"
    );
  }
  const record = input as Record<string, unknown>;
  const extra = Object.keys(record).filter(
    (key) => key !== "workspaceId" && key !== "appId"
  );
  if (extra.length) {
    throw new OpenWithValidationError(
      `The launch request accepts only workspaceId and appId (unexpected: ${extra.join(
        ", "
      )})`
    );
  }
  if (
    typeof record["workspaceId"] !== "string" ||
    record["workspaceId"].trim().length === 0
  ) {
    throw new OpenWithValidationError(
      "The launch request requires a non-empty workspaceId string"
    );
  }
  if (typeof record["appId"] !== "string" || record["appId"].trim().length === 0) {
    throw new OpenWithValidationError(
      "The launch request requires a non-empty appId string"
    );
  }
  return {
    workspaceId: record["workspaceId"],
    appId: record["appId"],
  };
}

/**
 * @description Open-with backend service
 * @summary Registered as `harness-open-with`. `apps()` lists the applications
 * discovered on the machine in menu order, `icon(id)` serves the discovered
 * app's own icon bytes, and `launch(request, remoteAddress)` validates the
 * request, refuses non-loopback peers, resolves the workspace folder through
 * the workspace registry, re-discovers the app and spawns the detached launch
 * command. Every method resolves `{ log, ctx }` through `logCtx(...)`.
 * @class OpenWithService
 * @extends Service
 * @category Plugins
 * @example
 * ```ts
 * import { Service } from "@decaf-ts/core";
 * import type { OpenWithService } from "@decaf-ts/harness-open-with";
 *
 * const openWith = Service.get<OpenWithService>("harness-open-with");
 * const { apps } = await openWith.apps();
 * ```
 */
@service("harness-open-with")
export class OpenWithService extends Service {
  private options: OpenWithServiceOptions = {};

  constructor() {
    super();
  }

  /**
   * @description Replace the injectable seams used by this service
   * @param {OpenWithServiceOptions} options - probe, launcher and lookup overrides.
   * @return {OpenWithService} this service for chaining.
   * @method
   */
  configure(options: OpenWithServiceOptions): OpenWithService {
    this.options = { ...this.options, ...options };
    return this;
  }

  /**
   * @description Reset every injected seam to its default
   * @return {OpenWithService} this service for chaining.
   * @method
   */
  reset(): OpenWithService {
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
   * @return {Promise<OpenWithAppsResponse>} discovered apps in menu order with
   * only `{ id, name, kind, icon }`.
   * @method
   */
  async apps(
    ...args: MaybeContextualArg<any>
  ): Promise<OpenWithAppsResponse> {
    const { log } = this.logCtx(args, this.apps);
    const discovered = await this.discover();
    const apps = discovered.map(toPublicApp);
    log.debug("Discovered open-with applications", { apps: apps.length });
    return { apps };
  }

  /**
   * @description Resolve the own icon of a discovered application
   * @param {string} id - discovered application id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<OpenWithIcon>} icon bytes and content type.
   * @throws {OpenWithNotFoundError} (404) for an unknown id or no resolvable icon.
   * @method
   */
  async icon(
    id: string,
    ...args: MaybeContextualArg<any>
  ): Promise<OpenWithIcon> {
    const { log } = this.logCtx(args, this.icon);
    const discovered = await this.discover();
    const app = discovered.find((entry) => entry.id === id);
    if (!app) {
      throw new OpenWithNotFoundError(
        `Unknown open-with application "${String(id)}"`
      );
    }
    const icon = await resolveAppIcon(app, this.probes());
    if (!icon) {
      throw new OpenWithNotFoundError(
        `No icon is available for the open-with application "${app.name}"`
      );
    }
    log.debug("Resolved open-with icon", {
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
   * folder or launcher failure becomes a 502 {@link OpenWithLaunchError}
   * naming the application and the reason.
   * @param {unknown} request - raw request body (`{ workspaceId, appId }` only).
   * @param {string} [remoteAddress] - peer socket address of the caller.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<OpenWithLaunchResponse>} `{ opened: true, appId, appName }`.
   * @throws {OpenWithForbiddenError} (403) for a non-loopback or absent peer.
   * @throws {OpenWithValidationError} (400) for an invalid body or unknown app.
   * @throws {OpenWithNotFoundError} (404) for an unregistered workspace.
   * @throws {OpenWithLaunchError} (502) when the folder is unavailable or the launch fails.
   * @method
   */
  async launch(
    request: unknown,
    remoteAddress: string | undefined,
    ...args: MaybeContextualArg<any>
  ): Promise<OpenWithLaunchResponse> {
    const { log } = this.logCtx(args, this.launch);
    const access = decideOpenWithAccess(remoteAddress);
    if (!access.allowed) {
      throw new OpenWithForbiddenError(
        access.reason ?? "Opening applications is only allowed from the local machine"
      );
    }
    const { workspaceId, appId } = validateLaunchBody(request);
    const workspace = this.options.workspaceLookup
      ? await this.options.workspaceLookup(workspaceId)
      : await this.lookupWorkspace(workspaceId);
    if (!workspace || !workspace.path) {
      throw new OpenWithNotFoundError(
        `Unknown workspace "${workspaceId}"`
      );
    }
    const discovered = await this.discover();
    const app = discovered.find((entry) => entry.id === appId);
    if (!app) {
      throw new OpenWithValidationError(
        `The application "${appId}" is not available on this machine`
      );
    }
    const probes = resolveDiscoveryProbes(this.probes());
    if (!(await probes.fs.isDirectory(workspace.path))) {
      throw new OpenWithLaunchError(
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
      throw new OpenWithLaunchError(`Failed to launch ${app.name}: ${reason}`);
    }
    log.info("Launched discovered application", {
      app: app.id,
      appName: app.name,
      workspaceId,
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
