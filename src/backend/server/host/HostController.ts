import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { DecafRequestContext, Service } from "@decaf-ts/for-nest";
import { WorkspaceDirectoryPicker } from "../../core/workspace/WorkspaceDirectoryPicker";
import { HostAccessGuard } from "./access";
import { HostError } from "./errors";
import {
  OpenInAppService,
  type OpenInAppRequest,
} from "./open-in-app/OpenInAppService";
import { HostPluginInventoryService } from "./PluginInventoryService";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new HostError(
      "HOST_BAD_REQUEST",
      `A ${field} string is required`
    );
  }
  return value;
}

@ComputerOnly()
@Controller("host")
@UseGuards(HostAccessGuard)
export class HostController {
  constructor(
    private readonly context: DecafRequestContext,
    @Service("harness-workspace-picker")
    private readonly picker: WorkspaceDirectoryPicker,
    @Service("harness-host-open-in-app")
    private readonly openInApp: OpenInAppService,
    @Service("harness-host-plugin-inventory")
    private readonly inventory: HostPluginInventoryService
  ) {}

  @Get("directory/list")
  directoryList(@Query("path") path?: string) {
    return this.picker.list(path, this.context);
  }

  @Post("directory/create")
  directoryCreate(@Body() body: { path?: string; name?: string } = {}) {
    return this.picker.createDirectory(
      requireString(body?.path, "path"),
      requireString(body?.name, "name"),
      this.context
    );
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
