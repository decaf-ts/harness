import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { HARNESS_BRANDING_ASSETS_TABLE } from "../../../shared/constants/tables";

/**
 * @description Durable branding asset row
 * @summary One row per branding asset target (`logo` or `favicon`), holding
 * the uploaded image as base64 with its media type, decoded byte size and
 * monotonically increasing version. The settings document carries the current
 * version of each target.
 * @class BrandingAsset
 * @category Server
 * @example
 * ```typescript
 * const row = new BrandingAsset({
 *   target: "logo",
 *   contentType: "image/png",
 *   data: "iVBORw0KGgo...",
 *   size: 1024,
 *   version: 1,
 *   updatedAt: new Date(),
 * });
 * ```
 */
@table(HARNESS_BRANDING_ASSETS_TABLE)
@model()
export class BrandingAsset extends Model {
  constructor(data?: ModelArg<BrandingAsset>) {
    super(data);
  }

  /** Asset target: `logo` or `favicon`. */
  @pk()
  target!: string;

  /** Allowed media type of the stored image. */
  @prop()
  contentType!: string;

  /** Base64-encoded image bytes. */
  @prop()
  data!: string;

  /** Decoded byte size of the stored image. */
  @prop()
  size!: number;

  /** Server-assigned version, strictly increasing per target. */
  @prop()
  version!: number;

  /** Time the asset was last written. */
  @prop()
  updatedAt!: Date;
}
