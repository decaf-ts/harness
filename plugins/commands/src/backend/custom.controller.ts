import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { CustomCommandFailure } from "./files.js";
import type { CustomCommandService } from "./custom.service.js";
import type {
  CustomCommandCreate,
  CustomCommandImportMode,
  CustomCommandResult,
  CustomCommandScope,
  CustomCommandUpdate,
} from "../shared/index.js";
import { ComputerOnly } from "@decaf-ts/harness-plugin-sdk/shared";

/**
 * @description HTTP surface of the custom command files
 * @summary Every route answers {@link CustomCommandResult}: a refused request
 * is `ok: false` with a stable code the client translates. Mounted while the
 * plugin is on; the plugin routes check the bearer token of the server.
 * @class CustomCommandsController
 * @category Commands
 */
@Controller("custom-commands")
export class CustomCommandsController {
  static readonly description =
    "Serves the custom command files: list, create, edit, switch, import and expand.";

  constructor(private readonly context: DecafRequestContext) {}

  private get commands(): CustomCommandService {
    return Service.get<CustomCommandService>("harness-custom-commands");
  }

  private async envelope<T>(
    run: () => Promise<T>
  ): Promise<CustomCommandResult<T>> {
    try {
      return { ok: true, value: await run() };
    } catch (error: unknown) {
      if (!(error instanceof CustomCommandFailure)) throw error;
      return {
        ok: false,
        error: { code: error.name, params: error.params },
      };
    }
  }

  /**
   * @description Rows of one scope
   * @param {CustomCommandScope} scope - global or project.
   * @param {string} [project] - workspace id.
   * @return {Promise<CustomCommandResult>} rows and diagnostics.
   */
  @Get()
  list(
    @Query("scope") scope: CustomCommandScope = "global",
    @Query("project") project?: string
  ) {
    return this.envelope(() => this.commands.list(scope, project, this.context));
  }

  /**
   * @description Workspaces offered as project scope
   * @return {Promise<CustomCommandResult>} the workspaces.
   */
  @Get("projects")
  projects() {
    return this.envelope(() => this.commands.projects());
  }

  /**
   * @description One created command for the form
   * @param {string} id - command id.
   * @return {Promise<CustomCommandResult>} its fields.
   */
  @Get("file")
  get(@Query("id") id: string) {
    return this.envelope(() => this.commands.get(id, this.context));
  }

  /**
   * @description The file of any listed command, for the preview
   * @param {string} id - command id.
   * @return {Promise<CustomCommandResult>} its path and text.
   */
  @Get("source")
  source(@Query("id") id: string) {
    return this.envelope(() => this.commands.source(id, this.context));
  }

  /**
   * @description Create a command file
   * @param {CustomCommandCreate} body - scope, name and texts.
   * @return {Promise<CustomCommandResult>} the new path.
   */
  @Post()
  create(@Body() body: CustomCommandCreate) {
    return this.envelope(() => this.commands.create(body, this.context));
  }

  /**
   * @description Edit a command file
   * @param {CustomCommandUpdate} body - path and changed fields.
   * @return {Promise<CustomCommandResult>} empty on success.
   */
  @Put()
  update(@Body() body: CustomCommandUpdate) {
    return this.envelope(() => this.commands.update(body, this.context));
  }

  /**
   * @description Delete a created command
   * @param {string} id - command id.
   * @return {Promise<CustomCommandResult>} empty on success.
   */
  @Delete()
  remove(@Query("id") id: string) {
    return this.envelope(() => this.commands.delete(id, this.context));
  }

  /**
   * @description Switch a command on or off
   * @param {object} body - command id and new state.
   * @return {Promise<CustomCommandResult>} empty on success.
   */
  @Post("toggle")
  toggle(@Body() body: { id: string; enabled: boolean }) {
    return this.envelope(() => this.commands.toggle(body, this.context));
  }

  /**
   * @description Scan the other harnesses' user command folders
   * @param {object} [body] - a `project` is refused: imports are global only.
   * @return {Promise<CustomCommandResult>} candidates per harness.
   */
  @ComputerOnly()
  @Post("import/scan")
  scan(@Body() body?: { project?: unknown }) {
    return this.envelope(async () => {
      this.globalOnly(body);
      return this.commands.scan(this.context);
    });
  }

  /**
   * @description Import the selected files into the global folder
   * @param {object} body - paths and mode; a `project` is refused.
   * @return {Promise<CustomCommandResult>} one result per file.
   */
  @ComputerOnly()
  @Post("import/run")
  run(
    @Body()
    body: {
      project?: unknown;
      paths?: unknown;
      mode?: CustomCommandImportMode;
    }
  ) {
    return this.envelope(async () => {
      this.globalOnly(body);
      return this.commands.import(
        {
          paths: Array.isArray(body?.paths)
            ? body.paths.filter(
                (path): path is string => typeof path === "string"
              )
            : [],
          mode: body?.mode === "symlink" ? "symlink" : "copy",
        },
        this.context
      );
    });
  }

  /**
   * @description Expand a typed `/name args` line for one session
   * @param {object} body - session id, line and the command chosen in the menu.
   * @return {Promise<CustomCommandResult>} the model-visible prompt.
   */
  @Post("expand")
  expand(
    @Body() body: { sessionId: string; line: string; commandId?: string }
  ) {
    return this.envelope(() =>
      this.commands.expand(
        body?.sessionId,
        body?.line,
        typeof body?.commandId === "string" ? body.commandId : undefined,
        this.context
      )
    );
  }

  private globalOnly(body?: { project?: unknown }): void {
    if (body?.project !== undefined) {
      throw new CustomCommandFailure("badRequest");
    }
  }
}
