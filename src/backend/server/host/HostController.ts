import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { DecafRequestContext, Service } from "@decaf-ts/for-nest";
import { Service as CoreService } from "@decaf-ts/core";
import type { ProjectService } from "../../core/project/ProjectService";
import { WorkspaceDirectoryPicker } from "../../core/workspace/WorkspaceDirectoryPicker";
import { HostAccessGuard } from "./access";
import {
  DirectoryPickerService,
  isLocalPersonRequest,
  parseDirectoryPickKind,
  type PickCallerRequest,
} from "./DirectoryPickService";
import { HostError } from "./errors";
import {
  OpenInAppService,
  type OpenInAppRequest,
} from "./open-in-app/OpenInAppService";
import { HostPluginInventoryService } from "./PluginInventoryService";
interface HostCallbackRequest extends PickCallerRequest {
  once?(event: string, listener: () => void): void;
  off?(event: string, listener: () => void): void;
}

interface HostCallbackResponse {
  once?(event: string, listener: () => void): void;
  off?(event: string, listener: () => void): void;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new HostError(
      "HOST_BAD_REQUEST",
      `A ${field} string is required`
    );
  }
  return value;
}

function projects(): ProjectService {
  return CoreService.get<ProjectService>("harness-projects");
}
@Controller("host")
@UseGuards(HostAccessGuard)
export class HostController {
  constructor(
    private readonly context: DecafRequestContext,
    @Service("harness-workspace-picker")
    private readonly picker: WorkspaceDirectoryPicker,
    @Service("harness-host-open-in-app")
    private readonly openInApp: OpenInAppService,
    @Service("harness-host-directory-pick")
    private readonly directoryPick: DirectoryPickerService,
    @Service("harness-host-plugin-inventory")
    private readonly inventory: HostPluginInventoryService
  ) {}

  @Get("directory/list")
  directoryList(@Query("path") path?: string) {
    return this.picker.list(path, this.context);
  }

  /**
   * @description The project the server suggests for a folder
   * @summary `GET /host/directory/project-suggest?path=` answers
   * `{ projectId, reason }` (`reason` `"folder"`, `"repository"` or the
   * `"default"` fallback to the Default project) or `null` when Default is
   * archived or missing; same guard as the folder listing routes the folder
   * field uses.
   * @param {string} [path] - folder path on disk.
   */
  @Get("directory/project-suggest")
  projectSuggest(@Query("path") path?: string) {
    return projects().suggestFor(typeof path === "string" ? path : "", this.context);
  }

  @Post("directory/create")
  directoryCreate(@Body() body: { path?: string; name?: string } = {}) {
    return this.picker.createDirectory(
      requireString(body?.path, "path"),
      requireString(body?.name, "name"),
      this.context
    );
  }

  @Get("directory/pick")
  async directoryPickAvailable(
    @Query("kind") kind: string | undefined,
    @Req() request: HostCallbackRequest
  ): Promise<{ available: boolean }> {
    const pickKind = parseDirectoryPickKind(kind);
    if (!isLocalPersonRequest(request)) return { available: false };
    return {
      available: await this.directoryPick.available(pickKind, this.context),
    };
  }

  @Post("directory/pick")
  @HttpCode(200)
  async directoryPickAt(
    @Body() body: { path?: string; kind?: string } = {},
    @Req() request: HostCallbackRequest,
    @Res({ passthrough: true }) response: HostCallbackResponse
  ): Promise<{ path: string | null }> {
    const pickKind = parseDirectoryPickKind(body?.kind);
    if (!isLocalPersonRequest(request)) {
      throw new HostError(
        "HOST_FORBIDDEN",
        "Only the person at this computer may open the chooser"
      );
    }
    const start =
      typeof body?.path === "string" && body.path.trim().length > 0
        ? body.path.trim()
        : undefined;
    const abort = new AbortController();
    const cancel = (): void => abort.abort();
    request?.once?.("aborted", cancel);
    response?.once?.("close", cancel);
    try {
      return await this.directoryPick.pick(
        pickKind,
        start,
        abort.signal,
        this.context
      );
    } finally {
      request?.off?.("aborted", cancel);
      response?.off?.("close", cancel);
    }
  }

  @Get("apps")
  apps() {
    return this.openInApp.apps(this.context);
  }

  @Post("open")
  open(@Body() body: OpenInAppRequest = {} as OpenInAppRequest) {
    return this.openInApp.open(body, this.context);
  }

  @Get(["plugins", "plugins/inventory"])
  plugins() {
    return this.inventory.snapshot(this.context);
  }
}
