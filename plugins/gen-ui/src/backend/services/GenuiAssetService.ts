import "reflect-metadata";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { GenuiNotFoundError, GenuiValidationError } from "../../shared/errors";

function withGenuiContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

const log = Logging.for("HarnessGenuiAssets");

/**
 * @description Flat, JavaScript-only asset name accepted by the route
 * @summary Byte-for-byte the audited regex: a leading alphanumeric plus
 * `[A-Za-z0-9._-]*` means no path separators and no `..` can survive, so the
 * `join` below cannot traverse outside the configured directory.
 * @const GENUI_ASSET_FILE_RE
 * @category Plugins
 * @memberOf module:harness-genui
 */
export const GENUI_ASSET_FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.js$/;

/**
 * @description Strong validator for one asset body
 * @param {Uint8Array} body - the file content.
 * @return {string} the quoted sha1 ETag.
 * @function genuiAssetEtag
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function genuiAssetEtag(body: Uint8Array): string {
  return `"${createHash("sha1").update(body).digest("hex").slice(0, 20)}"`;
}

/**
 * @description Whether an `If-None-Match` header already names the ETag
 * @param {string | string[] | undefined} header - the request header.
 * @param {string} etag - the current ETag.
 * @return {boolean} true when the client copy is current.
 * @function genuiEtagMatches
 * @category Plugins
 * @memberOf module:harness-genui
 */
export function genuiEtagMatches(
  header: string | string[] | undefined,
  etag: string
): boolean {
  const raw = Array.isArray(header) ? header.join(",") : header;
  if (raw === undefined) return false;
  return raw.split(",").some((candidate) => {
    const value = candidate.trim().replace(/^W\//, "");
    return value === "*" || value === etag;
  });
}

/**
 * @description One resolved lazy engine asset
 * @interface GenuiAsset
 * @category Plugins
 * @memberOf module:harness-genui
 */
export interface GenuiAsset {
  /** File content. */
  body: Buffer;
  /** Quoted strong validator. */
  etag: string;
  /** Explicit JavaScript content type. */
  contentType: "text/javascript; charset=utf-8";
}

/**
 * @description Serves the renderer's lazy engine bundles
 * @summary Registered as `harness-genui-assets`. The directory is configured by
 * the bundle from `GENUI__ASSETS__DIRECTORY`, resolved against the installed
 * plugin package. Only flat `.js` names pass the audited regex; the controller
 * adds `X-Content-Type-Options: nosniff` on every response (audit A-2).
 * @class GenuiAssetService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-genui
 */
@service("harness-genui-assets")
export class GenuiAssetService extends Service {
  private directory?: string;

  constructor() {
    super();
  }

  /**
   * @description Configure the served directory
   * @param {string} directory - absolute directory holding flat `.js` assets.
   * @return {void}
   */
  configure(
    directory: string | undefined,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log: ctxLog } = this.logCtx(
      withGenuiContext(args),
      this.configure
    );
    this.directory = directory === undefined ? undefined : resolve(directory);
    ctxLog.debug(`GenUI assets serve from "${this.directory}"`);
  }

  /**
   * @description Resolve the configured directory
   * @return {string} the absolute directory.
   * @throws {GenuiValidationError} when no directory is configured.
   */
  private assetDirectory(): string {
    if (!this.directory) {
      throw new GenuiValidationError(
        "The GenUI asset directory is not configured"
      );
    }
    return this.directory;
  }

  /**
   * @description Read one allowed asset
   * @param {string} file - the requested flat file name.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<GenuiAsset>} the body and validators.
   * @throws {GenuiValidationError} when the name is not an allowed asset.
   * @throws {GenuiNotFoundError} when the file does not exist.
   */
  async read(
    file: string,
    ...args: MaybeContextualArg<any>
  ): Promise<GenuiAsset> {
    const { log: ctxLog } = (await this.logCtx(args, "read", true)).for(this.read);
    if (typeof file !== "string" || !GENUI_ASSET_FILE_RE.test(file)) {
      throw new GenuiValidationError("The requested GenUI asset is not allowed");
    }
    const path = join(this.assetDirectory(), file);
    let body: Buffer;
    try {
      body = await readFile(path);
    } catch {
      ctxLog.debug(`Missing genui asset "${file}"`);
      throw new GenuiNotFoundError(`Unknown genui asset "${file}"`);
    }
    return {
      body,
      etag: genuiAssetEtag(body),
      contentType: "text/javascript; charset=utf-8",
    };
  }
}

void log;
