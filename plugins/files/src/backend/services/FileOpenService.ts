import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type {
  FileOpenAction,
  FileOpenRequest,
  FileOpenResult,
} from "../../shared/contracts";
import { FilesEnvironment } from "../../shared/config";
import {
  asFilesError,
  FilesDisabledError,
  FilesOpenError,
} from "../../shared/errors";
import {
  launchDetached,
  openCommandFor,
  resolveOpenTarget,
  type FileOpenLauncher,
} from "../open";
import { FileSearchService } from "./FileSearchService";

export interface FileOpenServiceOptions {
  readonly platform?: NodeJS.Platform;
  readonly dryRun?: boolean;
  readonly launch?: FileOpenLauncher;
}

function isAction(value: unknown): value is FileOpenAction {
  return value === "open" || value === "reveal";
}

function envFlag(value: unknown): boolean {
  if (value === true || value === 1) return true;
  if (typeof value === "string") {
    return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
  }
  return false;
}

function envDisabled(value: unknown): boolean {
  if (value === false) return true;
  if (typeof value === "string") {
    return ["0", "false", "no", "off"].includes(value.trim().toLowerCase());
  }
  return false;
}

@service("harness-files-open")
export class FileOpenService extends Service {
  private options: FileOpenServiceOptions = {};

  constructor() {
    super();
  }

  configure(options: FileOpenServiceOptions): FileOpenService {
    this.options = { ...this.options, ...options };
    return this;
  }

  reset(): FileOpenService {
    this.options = {};
    return this;
  }

  async open(
    request: FileOpenRequest,
    ...args: MaybeContextualArg<any>
  ): Promise<FileOpenResult> {
    const { log } = this.logCtx(args, this.open);
    const config = FilesEnvironment.files.open;
    if (config !== undefined && envDisabled(config.enabled)) {
      throw new FilesDisabledError("files open-path is disabled");
    }
    if (request === undefined || request === null) {
      throw new FilesOpenError(
        "FILES_OPEN_INVALID_PATH",
        "An open request requires a path"
      );
    }
    const action = request.action ?? "open";
    if (!isAction(action)) {
      throw new FilesOpenError(
        "FILES_OPEN_INVALID_PATH",
        `Unknown open action "${String(action)}"`
      );
    }
    const target = await resolveOpenTarget(
      this.workspace(...args),
      request.path
    );
    const platform = this.options.platform ?? process.platform;
    const command = openCommandFor(platform, action, target.path);
    const dryRun =
      this.options.dryRun ??
      (config !== undefined && envFlag(config.dryRun));
    if (!dryRun) {
      try {
        await (this.options.launch ?? launchDetached)(
          command.command,
          command.args
        );
      } catch (error: unknown) {
        throw new FilesOpenError(
          "FILES_OPEN_FAILED",
          `Failed to open ${target.path}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }
    }
    log.info("Opened workspace path", {
      action,
      kind: target.kind,
      dryRun,
    });
    return {
      opened: true,
      path: target.path,
      action,
      dryRun,
    };
  }

  private workspace(...args: MaybeContextualArg<any>): string {
    try {
      return Service.get<FileSearchService>("harness-files-search").workspace(
        ...args
      );
    } catch (error: unknown) {
      throw asFilesError(
        error,
        "files open-path requires the files search workspace",
        "FilesOpenError"
      );
    }
  }
}
