import "reflect-metadata";
import { spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { resolveHostConfig } from "../config";
import { HostError } from "../errors";
import {
  FILE_MANAGER_ID,
  findOpenInAppApp,
} from "./catalog";
import {
  buildLaunchArgs,
  resolveOpenInAppCatalog,
  type OpenInAppCatalogOptions,
  type ResolvedOpenInApp,
} from "./resolver";

export type OpenInAppAction = "open" | "reveal";

export interface OpenInAppRequest {
  readonly app?: string;
  readonly path: string;
  readonly action?: OpenInAppAction;
}

export interface OpenInAppAppInfo {
  readonly id: string;
  readonly name: string;
}

export interface OpenInAppResult {
  readonly opened: true;
  readonly app: string;
  readonly path: string;
  readonly action: OpenInAppAction;
  readonly dryRun: boolean;
}

export type OpenInAppLauncher = (
  command: string,
  args: readonly string[]
) => Promise<void>;

export interface OpenInAppServiceOptions extends OpenInAppCatalogOptions {
  readonly launch?: OpenInAppLauncher;
  readonly dryRun?: boolean;
}

export function launchDetached(
  command: string,
  args: readonly string[]
): Promise<void> {
  return new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(command, [...args], {
      detached: true,
      stdio: "ignore",
    });
    let settled = false;
    const settle = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.unref();
      if (error) rejectPromise(error);
      else resolvePromise();
    };
    const timer = setTimeout(() => settle(), 500);
    child.once("error", (error: Error) => settle(error));
    child.once("spawn", () => settle());
  });
}

function isAction(value: unknown): value is OpenInAppAction {
  return value === "open" || value === "reveal";
}

@service("harness-host-open-in-app")
export class OpenInAppService extends Service {
  private options: OpenInAppServiceOptions = {};
  private resolved?: Promise<Map<string, ResolvedOpenInApp>>;

  constructor() {
    super();
  }

  configure(options: OpenInAppServiceOptions): OpenInAppService {
    this.options = { ...this.options, ...options };
    this.resolved = undefined;
    return this;
  }

  reset(): OpenInAppService {
    this.options = {};
    this.resolved = undefined;
    return this;
  }

  private catalog(): Promise<Map<string, ResolvedOpenInApp>> {
    this.resolved ??= resolveOpenInAppCatalog(this.options);
    return this.resolved;
  }

  async apps(
    ...args: MaybeContextualArg<any>
  ): Promise<OpenInAppAppInfo[]> {
    const { log } = this.logCtx(args, this.apps);
    const resolved = await this.catalog();
    const apps = [...resolved.values()].map((entry) => ({
      id: entry.id,
      name: entry.name,
    }));
    log.debug("Resolved host open-in-app catalog", { apps: apps.length });
    return apps;
  }

  async open(
    request: OpenInAppRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<OpenInAppResult> {
    const { log } = this.logCtx(args, this.open);
    if (request === undefined || request === null) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        "An open-in-app request requires a path"
      );
    }
    const requested = request.path;
    if (typeof requested !== "string" || requested.length === 0) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        "An open-in-app request requires a non-empty path"
      );
    }
    if (!isAbsolute(requested)) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        "The open-in-app path must be absolute"
      );
    }
    const action = request.action ?? "open";
    if (!isAction(action)) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        `Unknown open-in-app action "${String(action)}"`
      );
    }
    const appId =
      typeof request.app === "string" && request.app.trim().length > 0
        ? request.app.trim()
        : FILE_MANAGER_ID;
    if (findOpenInAppApp(appId) === undefined) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        `Unknown open-in-app application "${appId}"`
      );
    }
    const target = resolve(requested);
    let info;
    try {
      info = await stat(target);
    } catch {
      throw new HostError(
        "HOST_NOT_FOUND",
        `The open-in-app path does not exist: ${target}`
      );
    }
    if (!info.isFile() && !info.isDirectory()) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        `The open-in-app path is not a file or directory: ${target}`
      );
    }
    const resolved = await this.catalog();
    const entry = resolved.get(appId);
    if (entry === undefined) {
      throw new HostError(
        "HOST_BAD_REQUEST",
        `The open-in-app application is unavailable on this host: ${appId}`
      );
    }
    const template =
      action === "reveal" && entry.revealArgs !== undefined
        ? entry.revealArgs
        : entry.args;
    const launchArgs = buildLaunchArgs(template, target);
    const dryRun = this.options.dryRun ?? resolveHostConfig().openDryRun;
    if (!dryRun) {
      try {
        await (this.options.launch ?? launchDetached)(entry.command, launchArgs);
      } catch (error: unknown) {
        throw new HostError(
          "HOST_OPEN_FAILED",
          `Failed to launch ${entry.name}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    log.info("Opened path in host application", {
      app: appId,
      action,
      dryRun,
    });
    return {
      opened: true,
      app: appId,
      path: target,
      action,
      dryRun,
    };
  }
}
