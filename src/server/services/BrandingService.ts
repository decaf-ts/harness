import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { BaseError, NotFoundError } from "@decaf-ts/db-decorators";
import { HarnessError, asHarnessError } from "../../shared/errors";
import {
  isBrandingTarget,
  normalizeBrandingSettings,
  validateBrandingUpload,
  type BrandingTarget,
} from "../../shared/settings";
import { BrandingAsset } from "../models/BrandingAsset";
import { SettingsService } from "./SettingsService";

/** Stored image returned by {@link BrandingService.get}. */
export interface BrandingAssetContent {
  contentType: string;
  data: Buffer;
  version: number;
}

/** Upload payload accepted by {@link BrandingService.put}. */
export interface BrandingAssetUpload {
  contentType?: unknown;
  data?: unknown;
}

/**
 * @description Branding asset storage for the harness server
 * @summary Stores one `logo` and one `favicon` image through `ModelService`,
 * enforcing the target media types and byte caps from the shared branding
 * rules. Each successful upload bumps the target version recorded in the
 * settings document; deletion resets it to zero. Image data is never logged.
 * @class BrandingService
 * @category Server
 * @example
 * ```typescript
 * const branding = new BrandingService(settings);
 * const { version } = await branding.put("logo", { contentType: "image/png", data }, ctx);
 * ```
 */
@service("harness-branding")
export class BrandingService extends Service {
  private persistence?: ModelService<BrandingAsset>;

  constructor() {
    super();
  }

  private settings(): SettingsService {
    return Service.get<SettingsService>("harness-settings");
  }

  /**
   * @description Read the stored image of one branding target
   * @param {string} target - `logo` or `favicon`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<BrandingAssetContent>} the stored image bytes and type.
   * @throws {HarnessError} `NotFoundError` (404) for an unknown or unset target.
   * @method
   * @memberOf BrandingService
   */
  async get(
    target: string,
    ...args: MaybeContextualArg<any>
  ): Promise<BrandingAssetContent> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const resolved = this.requireTarget(target);
    const row = await this.readRow(resolved, ...args);
    if (!row) {
      throw new HarnessError(
        `Branding asset "${resolved}" is not set`,
        "NotFoundError",
        404
      );
    }
    log.debug("Read branding asset", {
      target: resolved,
      size: row.size,
      version: row.version,
    });
    return {
      contentType: row.contentType,
      data: Buffer.from(row.data, "base64"),
      version: row.version,
    };
  }

  /**
   * @description Validate and store one branding asset
   * @summary Validates the media type, base64 payload and byte cap, replaces
   * the target row with a strictly greater version and records the new version
   * in the settings document without dropping the other branding fields.
   * @param {string} target - `logo` or `favicon`.
   * @param {BrandingAssetUpload} upload - submitted `{ contentType, data }`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<{ version: number }>} the new version.
   * @throws {HarnessError} `NotFoundError` (404), `ValidationError` (400) or
   * `PayloadTooLargeError` (413).
   * @method
   * @memberOf BrandingService
   */
  async put(
    target: string,
    upload: BrandingAssetUpload,
    ...args: MaybeContextualArg<any>
  ): Promise<{ version: number }> {
    const { log } = (await this.logCtx(args, "put", true)).for(this.put);
    const resolved = this.requireTarget(target);
    const validated = validateBrandingUpload(
      resolved,
      upload?.contentType,
      upload?.data
    );
    const current = await this.settings().get(...args);
    const stored = normalizeBrandingSettings(current.values?.branding);
    const existing = await this.readRow(resolved, ...args);
    const storedVersion =
      resolved === "logo" ? stored.logoVersion : stored.faviconVersion;
    const version = Math.max(existing?.version ?? 0, storedVersion) + 1;
    const row = new BrandingAsset({
      target: resolved,
      contentType: validated.contentType,
      data: validated.data,
      size: validated.size,
      version,
      updatedAt: new Date(),
    });
    try {
      if (existing) {
        await this.repo().update(row, ...args);
      } else {
        await this.repo().create(row, ...args);
      }
    } catch (error) {
      throw asHarnessError(
        error,
        `Failed to store branding asset "${resolved}"`,
        "BrandingStorageError"
      );
    }
    await this.settings().updateBrandingAssetVersion(resolved, version, ...args);
    log.info("Stored branding asset", {
      target: resolved,
      size: validated.size,
      version,
    });
    return { version };
  }

  /**
   * @description Delete the stored image of one branding target
   * @summary Removes the target row when present and resets the target version
   * in the settings document to zero. Deleting an unset target is idempotent.
   * @param {string} target - `logo` or `favicon`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<void>} resolves once the row and version are cleared.
   * @throws {HarnessError} `NotFoundError` (404) for an unknown target.
   * @method
   * @memberOf BrandingService
   */
  async delete(
    target: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "delete", true)).for(this.delete);
    const resolved = this.requireTarget(target);
    const existing = await this.readRow(resolved, ...args);
    if (existing) {
      try {
        await this.repo().delete(resolved, ...args);
      } catch (error) {
        if (!(error instanceof NotFoundError)) {
          throw asHarnessError(
            error,
            `Failed to delete branding asset "${resolved}"`,
            "BrandingStorageError"
          );
        }
      }
    }
    await this.settings().updateBrandingAssetVersion(resolved, 0, ...args);
    log.info("Deleted branding asset", { target: resolved });
  }

  private requireTarget(target: string): BrandingTarget {
    if (!isBrandingTarget(target)) {
      throw new HarnessError(
        `Unknown branding target: ${target}`,
        "NotFoundError",
        404
      );
    }
    return target;
  }

  private async readRow(
    target: BrandingTarget,
    ...args: MaybeContextualArg<any>
  ): Promise<BrandingAsset | undefined> {
    try {
      return await this.repo().read(target, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      if (error instanceof BaseError) throw error;
      throw asHarnessError(
        error,
        `Failed to read branding asset "${target}"`,
        "BrandingReadError"
      );
    }
  }

  private repo(): ModelService<BrandingAsset> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        BrandingAsset,
        ModelService<BrandingAsset>
      >(BrandingAsset);
    }
    return this.persistence;
  }
}
