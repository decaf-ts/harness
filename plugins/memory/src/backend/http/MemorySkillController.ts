import "reflect-metadata";
import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import { MemoryValidationError } from "../../shared/errors";
import { MemorySkillLifecycleService } from "../services/MemorySkillLifecycleService";

function lifecycle(): MemorySkillLifecycleService {
  return Service.get<MemorySkillLifecycleService>(
    "harness-memory-skill-lifecycle"
  );
}

/**
 * @description HTTP surface for the memory-backed skill lifecycle
 * @summary Mounted at `/memory` when the memory bundle registers controllers.
 * Read routes expose the catalog, alias map and one skill snapshot; the rename
 * and merge routes have `preview` and `commit` variants that carry the
 * confirmation token forward. Every handler validates its body shape, resolves
 * the {@link MemorySkillLifecycleService} from the service registry and forwards
 * the decaf request context, so failures keep the memory error codes.
 * @param {DecafRequestContext} context - the decaf request context injected by `for-nest`.
 * @class MemorySkillController
 * @category Plugins
 * @memberOf module:harness-memory
 */
@Controller("memory")
export class MemorySkillController {
  static readonly description =
    "Serves memory-backed skill lifecycle endpoints for listing, renaming, and merging skills.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description List every project and cross-session skill
   * @returns {Promise<Array<Object>>} the skill summaries.
   */
  @Get("skills")
  catalog(): Promise<any> {
    return lifecycle().catalog(this.context);
  }

  /**
   * @description Read the alias map for retired skill names
   * @returns {Promise<Object>} alias to current-name pairs.
   */
  @Get("skills/aliases")
  aliases(): Promise<any> {
    return lifecycle().aliases(this.context);
  }

  /**
   * @description Read one skill with its version history
   * @param {string} name - skill name or alias.
   * @returns {Promise<Object>} the snapshot.
   */
  @Get("skills/:name")
  snapshot(@Param("name") name: string): Promise<any> {
    return lifecycle().snapshot(name, this.context);
  }

  /**
   * @description Preview a rename and issue its confirmation token
   * @param {Object} body - `{ from: string, to: string }`.
   * @returns {Promise<Object>} the rename preview.
   */
  @Post("skills/rename/preview")
  previewRename(
    @Body() body: { from?: string; to?: string }
  ): Promise<any> {
    if (
      !body ||
      typeof body.from !== "string" ||
      typeof body.to !== "string"
    ) {
      throw new MemoryValidationError(
        "A rename preview requires from and to skill names"
      );
    }
    return lifecycle().previewRename(body.from, body.to, this.context);
  }

  /**
   * @description Rename a skill using a preview token or explicit confirmation
   * @param {Object} body - `{ from: string, to: string, token?: string, confirmed?: boolean }`.
   * @returns {Promise<Object>} the renamed skill record.
   */
  @Post("skills/rename")
  rename(
    @Body()
    body: { from?: string; to?: string; token?: string; confirmed?: boolean }
  ): Promise<any> {
    if (
      !body ||
      typeof body.from !== "string" ||
      typeof body.to !== "string"
    ) {
      throw new MemoryValidationError(
        "A rename requires from and to skill names"
      );
    }
    if (body.token !== undefined && typeof body.token !== "string") {
      throw new MemoryValidationError("token must be a string");
    }
    if (body.confirmed !== undefined && typeof body.confirmed !== "boolean") {
      throw new MemoryValidationError("confirmed must be a boolean");
    }
    return lifecycle().rename(
      body.from,
      body.to,
      {
        ...(body.token === undefined ? {} : { token: body.token }),
        ...(body.confirmed === undefined
          ? {}
          : { confirmed: body.confirmed }),
      },
      this.context
    );
  }

  /**
   * @description Preview a merge into a survivor skill
   * @param {Object} body - `{ target: string, sources: string[] }`.
   * @returns {Promise<Object>} the merge preview and assembled body.
   */
  @Post("skills/merge/preview")
  previewMerge(
    @Body() body: { target?: string; sources?: unknown }
  ): Promise<any> {
    return lifecycle().previewMerge(
      requireName(body?.target, "target"),
      requireNames(body?.sources),
      this.context
    );
  }

  /**
   * @description Merge skills into a survivor using a preview token or explicit confirmation
   * @param {Object} body - `{ target: string, sources: string[], token?: string, content?: string, confirmed?: boolean }`.
   * @returns {Promise<Object>} the saved survivor and the authorizing preview.
   */
  @Post("skills/merge")
  merge(
    @Body()
    body: {
      target?: string;
      sources?: unknown;
      token?: string;
      content?: string;
      confirmed?: boolean;
    }
  ): Promise<any> {
    if (body?.token !== undefined && typeof body.token !== "string") {
      throw new MemoryValidationError("token must be a string");
    }
    if (body?.content !== undefined && typeof body.content !== "string") {
      throw new MemoryValidationError("content must be a string");
    }
    if (body?.confirmed !== undefined && typeof body.confirmed !== "boolean") {
      throw new MemoryValidationError("confirmed must be a boolean");
    }
    return lifecycle().merge(
      requireName(body?.target, "target"),
      requireNames(body?.sources),
      {
        ...(body?.token === undefined ? {} : { token: body.token }),
        ...(body?.content === undefined ? {} : { content: body.content }),
        ...(body?.confirmed === undefined
          ? {}
          : { confirmed: body.confirmed }),
      },
      this.context
    );
  }
}

/**
 * @description Validate a required skill-name field
 * @param {unknown} value - raw field value.
 * @param {string} field - field name used in the failure message.
 * @returns {string} the validated name.
 * @throws {MemoryValidationError} when the value is not a non-empty string.
 */
function requireName(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new MemoryValidationError(`${field} must be a skill name`);
  }
  return value;
}

/**
 * @description Validate a required, non-empty skill-name array
 * @param {unknown} value - raw `sources` value.
 * @returns {string[]} the validated names.
 * @throws {MemoryValidationError} when the value is not a non-empty array or an entry is invalid.
 */
function requireNames(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new MemoryValidationError("sources must be a non-empty array");
  }
  return value.map((entry, index) => requireName(entry, `sources[${index}]`));
}
