import "reflect-metadata";
import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { FileQuote } from "../../shared/quotes";
import { FileQuotesService } from "../services/FileQuotesService";

function quotes(): FileQuotesService {
  return Service.get<FileQuotesService>("harness-files-quotes");
}

/**
 * @description REST surface of the composer chips
 * @summary `GET` and `PUT /files/sessions/:sessionId/quotes`, mounted while the
 * files plugin is enabled and authenticated like the other REST routes.
 * @class FilesQuotesController
 * @category Plugins
 */
@Controller("files/sessions")
export class FilesQuotesController {
  static readonly description = "Serves the composer chips of each session.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Read the chips of a session
   * @param {string} sessionId - durable session id.
   * @returns {Promise<object>} `{ quotes }`.
   */
  @Get(":sessionId/quotes")
  async get(@Param("sessionId") sessionId: string): Promise<{ quotes: FileQuote[] }> {
    return { quotes: await quotes().get(sessionId, this.context) };
  }

  /**
   * @description Replace the chips of a session
   * @param {string} sessionId - durable session id.
   * @param {unknown} body - `{ quotes }`.
   * @returns {Promise<object>} `{ quotes }` as stored.
   */
  @Put(":sessionId/quotes")
  async set(
    @Param("sessionId") sessionId: string,
    @Body() body: unknown
  ): Promise<{ quotes: FileQuote[] }> {
    return { quotes: await quotes().set(sessionId, body, this.context) };
  }
}
