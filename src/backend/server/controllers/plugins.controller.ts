import "reflect-metadata";
import { Body, Controller, Get, Param, Post, Query, Req, Res } from "@nestjs/common";
import { readFile, realpath } from "node:fs/promises";
import { join } from "node:path";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk";
import {
  describeError,
  HarnessError,
  PluginDisabledByConfigError,
  PluginLoadError,
  PluginManagementError,
  PluginMissingDependencyError,
  PluginNotInstalledError,
  PluginNotTrustedError,
  PluginToggleRefusedError,
} from "../../../shared/errors";
import { PluginLoaderService } from "../../plugins/PluginLoaderService";
import { isPathInside } from "../../core/tools/FileSystemService";
import { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import type { PluginStatus } from "../../plugins/types";
import { isLoopbackAddress } from "../auth/remote-method.guard";
import { buildPluginDetail, type PluginDetailView } from "./plugin-detail";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

/**
 * @description One fixed sentence for a toggle failure that is not one of our refusals
 * @summary Its detail never leaves the server log; the error class and status still
 * tell the screen which kind of failure it was.
 * @const PLUGIN_TOGGLE_FAILED_REASON
 * @category Server
 */
const PLUGIN_TOGGLE_FAILED_REASON = "The plugin failed to start; see the log of the server.";

/** Our own toggle refusals: their message is built from the plugin and service names only. */
function isOwnToggleRefusal(error: unknown): error is HarnessError {
  return (
    error instanceof PluginDisabledByConfigError ||
    error instanceof PluginNotTrustedError ||
    error instanceof PluginNotInstalledError ||
    error instanceof PluginMissingDependencyError ||
    error instanceof PluginToggleRefusedError
  );
}

/**
 * @description HTTP surface for installed harness plugins
 * @summary Lists discovered plugins and toggles their bundle registrations.
 * Enabling or disabling after boot affects tools, prompt sections, and event
 * listeners; REST routes for plugin models are fixed when the Nest module is
 * built at boot. Every status carries `trustModel: "process"` because enabling
 * a plugin runs it with full process-level trust.
 * @class PluginsController
 * @category Server
 */
@Controller("plugins")
export class PluginsController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly loader: PluginLoaderService,
    private readonly contributions: ContributionRegistry
  ) {}

  /**
   * @description List installed plugins and their state, including the process-level trust model
   * @return {Promise<PluginStatus[]>} the plugin statuses.
   * @method
   * @memberOf PluginsController
   */
  @Get()
  async list(): Promise<PluginStatus[]> {
    const statuses = await this.loader.status(this.context);
    let approvalChannel: "interactive" | "unavailable" = "unavailable";
    try {
      const tools = Service.get<any>("harness-tools");
      approvalChannel =
        tools && typeof tools.approvalChannel === "function"
          ? tools.approvalChannel(this.context)
          : tools?.settings?.()?.guardMode === "ask" &&
              typeof tools?.settings?.()?.approvalHandler === "function"
            ? "interactive"
            : "unavailable";
    } catch {
      approvalChannel = "unavailable";
    }
    return statuses.map((status) => ({ ...status, approvalChannel }));
  }

  /**
   * @description Read the README, contribution map, and metadata of one plugin
   * @summary Returns the installed plugin's own README/CHANGELOG (bounded text
   * intended for the client's safe markdown subset), the capabilities it
   * declares, and every contribution it owns in the live catalog. Secrets are
   * never included; only manifest metadata and package-shipped documentation.
   * @param {string} id - the plugin package name.
   * @return {Promise<PluginDetailView>} the plugin detail payload.
   * @method
   * @memberOf PluginsController
   */
  @Get(":id/detail")
  detail(@Param("id") id: string): Promise<PluginDetailView> {
    return buildPluginDetail(
      this.loader,
      this.contributions,
      id,
      this.context
    );
  }

  /**
   * @description Read the revisioned client-plane contribution catalog
   * @summary Serves the live `@panel`/`@page`/`@flow`/`@theme`/`@locale`
   * contribution catalog tagged with its `catalogRevision`. A client that
   * already holds the current revision (`?rev=<n>`) receives a `304` so it can
   * keep its reconciled registry without re-parsing the payload. `settings`
   * lists the settings sections, also those of the plugins that are off, which
   * `panels` leaves out.
   * @param {string} [rev] - the catalog revision the client already holds.
   * @param {any} res - the HTTP response used for the 304 revalidation path.
   * @return {void}
   * @method
   * @memberOf PluginsController
   */
  @Get("ui-contributions")
  uiContributions(@Query("rev") rev: string | undefined, @Res() res: any): void {
    const catalog = this.contributions.catalog();
    const parsed = rev === undefined ? Number.NaN : Number(rev);
    if (Number.isFinite(parsed) && parsed === catalog.catalogRevision) {
      res.status(304).end();
      return;
    }
    res.setHeader("cache-control", "no-cache");
    res
      .status(200)
      .json({ ...catalog, settings: this.loader.settingsSections() });
  }

  /**
   * @description Serve a plugin's declared client UI entry module
   * @summary The client probes `/plugins/:id/ui/index.js` for every plugin that
   * owns a contribution and resolves the catalog's `component` name from the
   * resulting module namespace. When the installed, enabled plugin declares a
   * `./ui` export in its `package.json`, that built module is served so its
   * `@panel`/`@page` classes are actually exported. Plugins that ship no client
   * bundle keep the successful empty-module probe (`export {}`), so the
   * best-effort dynamic import still settles and the build-time contribution
   * plane stays untouched.
   * @param {string} id - the plugin package name or manifest id.
   * @param {any} res - the raw HTTP response.
   * @return {Promise<void>}
   * @method
   * @memberOf PluginsController
   */
  @Get(":id/ui/index.js")
  async uiModule(@Param("id") id: string, @Res() res: any): Promise<void> {
    res.setHeader("content-type", "text/javascript; charset=utf-8");
    res.setHeader("cache-control", "no-cache");
    try {
      const statuses = await this.loader.status(this.context);
      const match = statuses.find(
        (entry) => entry.id === id || entry.name === id
      );
      if (match?.enabled) {
        const entry = await resolvePluginUiEntry(match.directory);
        if (entry) {
          res.status(200).send(await readFile(entry));
          return;
        }
      }
    } catch {
      // A missing or malformed package manifest falls back to the empty module.
    }
    res.status(200).send("export {};\n");
  }

  /**
   * @description Serve a plugin theme stylesheet
   * @summary Resolves a `theme` contribution reference (`./theme/<file>`) from
   * the installed plugin package. The path is confined to the package's
   * `theme/` directory with a realpath containment check, so a traversal
   * attempt cannot read outside the plugin. A missing plugin, file, or theme
   * directory returns `404`; only `text/css` is served.
   * @param {string} id - the plugin package name or manifest id.
   * @param {string} file - the stylesheet filename within `theme/`.
   * @param {any} res - the raw HTTP response.
   * @return {Promise<void>}
   * @method
   * @memberOf PluginsController
   */
  @Get(":id/theme/:file")
  async theme(
    @Param("id") id: string,
    @Param("file") file: string,
    @Res() res: any
  ): Promise<void> {
    try {
      const statuses = await this.loader.status(this.context);
      const match = statuses.find(
        (entry) => entry.id === id || entry.name === id
      );
      if (!match) {
        res.status(404).end();
        return;
      }
      if (!match.enabled) {
        res.status(404).end();
        return;
      }
      const root = await realpath(join(match.directory, "theme"));
      const target = await realpath(join(root, file));
      if (!isPathInside(root, target)) {
        res.status(404).end();
        return;
      }
      const body = await readFile(target);
      res.setHeader("content-type", "text/css; charset=utf-8");
      res.setHeader("cache-control", "no-cache");
      res.status(200).send(body);
    } catch {
      res.status(404).end();
    }
  }

  /**
   * @description Enable a plugin's bundles
   * @summary Accepts the plugin package name or its manifest id; the enabled
   * state is saved under the package name. An unknown plugin answers `404`; an
   * id shared by two packages answers `409` without enabling either. A plugin
   * that would not end on answers with the reason, never with `200`.
   * @param {string} id - the plugin package name or manifest id.
   * @return {Promise<PluginStatus>} the updated status.
   * @throws {HarnessError} with the reason, without paths, secrets or stack.
   * @method
   * @memberOf PluginsController
   */
  @ComputerOnly()
  @Post(":id/enable")
  enable(@Param("id") id: string): Promise<PluginStatus> {
    return this.toggle(id, true);
  }

  /**
   * @description Disable a plugin's bundles
   * @summary Accepts the plugin package name or its manifest id; the disabled
   * state is saved under the package name and a locked plugin is refused by
   * either. An unknown plugin answers `404`; an id shared by two packages
   * answers `409` without disabling either.
   * @param {string} id - the plugin package name or manifest id.
   * @return {Promise<PluginStatus>} the updated status.
   * @method
   * @memberOf PluginsController
   */
  @ComputerOnly()
  @Post(":id/disable")
  disable(@Param("id") id: string): Promise<PluginStatus> {
    return this.toggle(id, false);
  }

  /**
   * Turns a plugin on or off. Our own refusals pass through unchanged: their message names only
   * the plugin and its dependencies. Any other failure keeps its class and status with one fixed
   * sentence, and the full text goes to the server log with its secrets redacted; the class name
   * survives the production masking of the server so the screen can still tell the reasons apart.
   */
  private async toggle(id: string, enabled: boolean): Promise<PluginStatus> {
    try {
      return await this.loader.setEnabled(id, enabled, this.context);
    } catch (error: unknown) {
      if (isOwnToggleRefusal(error)) throw error;
      this.logToggleFailure(id, enabled, error);
      const code =
        typeof (error as { code?: unknown })?.code === "number"
          ? (error as { code: number }).code
          : 500;
      if (error instanceof PluginLoadError) {
        throw new PluginLoadError(PLUGIN_TOGGLE_FAILED_REASON, { code });
      }
      if (error instanceof PluginManagementError) {
        throw new PluginManagementError(PLUGIN_TOGGLE_FAILED_REASON);
      }
      throw new HarnessError(PLUGIN_TOGGLE_FAILED_REASON, "PluginToggleFailedError", code);
    }
  }

  /** Writes the full detail of a failed toggle to the server log, with its secrets redacted. */
  private logToggleFailure(id: string, enabled: boolean, error: unknown): void {
    let detail = describeError(error);
    try {
      detail = redactSecrets(detail);
    } catch {
      detail = "";
    }
    Logging.for("PluginsController").error(
      `Failed to ${enabled ? "enable" : "disable"} plugin "${id}": ${detail}`
    );
  }

  /**
   * @description Update a plugin's runtime configuration
   * @param {string} id - the plugin package name or manifest id.
   * @param {Record<string, unknown>} [body] - configuration patch plus merge/persist flags.
   * @return {Promise<PluginStatus>} the updated plugin status.
   * @method
   * @memberOf PluginsController
   */
  @ComputerOnly()
  @Post(":id/config")
  async updateConfig(
    @Param("id") id: string,
    @Body() body: Record<string, unknown> = {},
    @Req() request?: { socket?: { remoteAddress?: string } }
  ): Promise<PluginStatus> {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new HarnessError(
        "Plugin config updates require an object body",
        "ValidationError",
        400
      );
    }
    if (body.merge !== undefined && typeof body.merge !== "boolean") {
      throw new HarnessError(
        "Plugin config `merge` must be a boolean",
        "ValidationError",
        400
      );
    }
    let config: Record<string, unknown>;
    if (
      body.config !== undefined &&
      body.config !== null &&
      typeof body.config === "object" &&
      !Array.isArray(body.config)
    ) {
      config = body.config as Record<string, unknown>;
    } else if (body.config !== undefined) {
      throw new HarnessError(
        "Plugin config `config` must be an object",
        "ValidationError",
        400
      );
    } else {
      const { merge: _merge, ...rest } = body;
      config = rest;
    }
    if (await this.isLocalUserOnlyTarget(id)) {
      if (!isLoopbackAddress(request?.socket?.remoteAddress)) {
        throw new HarnessError(
          "Plugin settings for local-user-only plugins can only be changed from the local machine",
          "PluginSettingsForbiddenError",
          403
        );
      }
    }
    return this.loader.updateConfig(
      id,
      config,
      { merge: body.merge === undefined ? true : body.merge === true },
      this.context
    );
  }

  /**
   * @description Whether a config route target is declared local-user-only
   * @summary Reads the manifest `localUserOnly` property through the loader, so
   * whitespace variants such as `/plugins/%20hooks/config` and any future
   * local-user-only plugin are covered without hard-coded package names.
   * @param {string} id - the raw route parameter.
   * @return {Promise<boolean>} true when the target's manifest is local-user-only.
   */
  private async isLocalUserOnlyTarget(id: string): Promise<boolean> {
    const key = typeof id === "string" ? id.trim() : "";
    if (!key) return false;
    try {
      const manifest = await this.loader.manifestForTarget(key);
      return manifest?.localUserOnly === true;
    } catch {
      return false;
    }
  }
}

/**
 * @description Picks the runtime target from a package `exports` condition
 * @summary Walks the `import`/`browser`/`default`/`require` conditions in order
 * and ignores declaration-only (`types`) conditions, so a `./ui` export that is
 * `{ import: { types, default } }` resolves to the emitted JavaScript module
 * rather than its `.d.mts` file.
 * @param {unknown} value - an `exports` entry or condition object.
 * @return {string | undefined} the first runtime path, when present.
 * @function pickUiExportTarget
 * @category Server
 */
function pickUiExportTarget(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  for (const key of ["import", "browser", "default", "require"]) {
    const candidate = pickUiExportTarget(record[key]);
    if (candidate) return candidate;
  }
  return undefined;
}

/**
 * @description Resolves an installed plugin's built `./ui` entry file
 * @summary Reads the plugin package's `package.json`, follows the `./ui`
 * runtime export condition, and confines the resolved file to the plugin
 * directory. Returns `undefined` when the package has no `./ui` export, the
 * manifest is unreadable, or the resolved path escapes the package.
 * @param {string} directory - the installed plugin package root.
 * @return {Promise<string | undefined>} the absolute `./ui` entry path, if any.
 * @function resolvePluginUiEntry
 * @category Server
 */
async function resolvePluginUiEntry(
  directory: string
): Promise<string | undefined> {
  let manifest: { exports?: Record<string, unknown> } | undefined;
  try {
    manifest = JSON.parse(
      await readFile(join(directory, "package.json"), "utf8")
    );
  } catch {
    return undefined;
  }
  const target = pickUiExportTarget(manifest?.exports?.["./ui"]);
  if (!target) return undefined;
  try {
    const root = await realpath(directory);
    const resolved = await realpath(join(root, target));
    return resolved !== root && isPathInside(root, resolved) ? resolved : undefined;
  } catch {
    return undefined;
  }
}
