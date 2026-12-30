import "reflect-metadata";
import { pipeline } from "node:stream/promises";
import { Controller, Get, Req, Res } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { Service } from "@decaf-ts/core";
import type { FilePreviewService } from "../services/FilePreviewService";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain; charset=utf-8",
};

/**
 * @description The saved files of an HTML preview
 * @summary `GET /files-preview/:ticket/<path>` is exempt from the bearer token:
 * the ticket is the authority, and only the authenticated `preview` route of a
 * workspace gives one. Every answer is sandboxed, so the page stays without the
 * origin of the server even when it is opened outside the frame.
 * @class FilesPreviewController
 */
@Controller("files-preview")
export class FilesPreviewController {
  static readonly description = "Serves the saved files of a sandboxed HTML preview.";

  constructor(private readonly context: DecafRequestContext) {}

  /**
   * @description Stream one file of a preview
   * @param {{ url: string }} request - request whose path holds ticket and file.
   * @param {object} response - response receiving the bytes.
   * @returns {Promise<void>} resolves once the stream ends.
   */
  @Get(":ticket/*")
  async file(
    @Req() request: { url: string },
    @Res() response: { writeHead(status: number, headers: Record<string, string>): unknown }
  ): Promise<void> {
    const [, , ticket, ...rest] = request.url.split("?")[0].split("/");
    const file = await Service.get<FilePreviewService>("harness-files-preview").open(
      ticket,
      rest.join("/"),
      this.context
    );
    const extension = file.relative.slice(file.relative.lastIndexOf(".") + 1).toLowerCase();
    response.writeHead(200, {
      "Content-Type": CONTENT_TYPES[extension] ?? "application/octet-stream",
      "Content-Length": String(file.size),
      "Content-Security-Policy":
        "sandbox allow-scripts allow-popups allow-downloads allow-modals; object-src 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-cache",
    });
    try {
      await pipeline(file.stream, response as unknown as NodeJS.WritableStream);
    } catch {
      // The client went away after the headers were sent.
    }
  }
}
