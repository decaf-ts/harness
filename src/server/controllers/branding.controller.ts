import "reflect-metadata";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { BrandingService } from "../services/BrandingService";
import type { BrandingAssetUpload } from "../services/BrandingService";

/** Minimal response writer used to set the image response headers. */
interface HeaderWriter {
  setHeader(name: string, value: string | number): void;
}

/**
 * @description HTTP surface for the logo and favicon branding assets
 * @summary Mounted at `/branding/:target`. `GET` serves the stored bytes with
 * `nosniff` and a sandbox content security policy; `PUT` accepts a JSON
 * base64 upload and returns the new version; `DELETE` removes the asset.
 * Mutating requests inherit the server host/origin guard.
 * @class BrandingController
 * @category Server
 */
@Controller("branding")
export class BrandingController {
  constructor(
    private readonly context: DecafRequestContext,
    private readonly branding: BrandingService
  ) {}

  /**
   * @description Serve the stored image of one branding target
   * @param {string} target - `logo` or `favicon`.
   * @param {HeaderWriter} response - response writer for the image headers.
   * @return {Promise<StreamableFile>} the stored image bytes.
   * @method
   * @memberOf BrandingController
   */
  @Get(":target")
  async get(
    @Param("target") target: string,
    @Res({ passthrough: true }) response: HeaderWriter
  ): Promise<StreamableFile> {
    const asset = await this.branding.get(target, this.context);
    response.setHeader("Content-Type", asset.contentType);
    response.setHeader("Content-Length", asset.data.length);
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; sandbox"
    );
    return new StreamableFile(asset.data);
  }

  /**
   * @description Upload a branding image as JSON base64
   * @param {string} target - `logo` or `favicon`.
   * @param {BrandingAssetUpload} body - submitted `{ contentType, data }`.
   * @return {Promise<{ version: number }>} the new stored version.
   * @method
   * @memberOf BrandingController
   */
  @Put(":target")
  put(
    @Param("target") target: string,
    @Body() body: BrandingAssetUpload = {}
  ): Promise<{ version: number }> {
    return this.branding.put(target, body ?? {}, this.context);
  }

  /**
   * @description Remove the stored branding image
   * @param {string} target - `logo` or `favicon`.
   * @return {Promise<void>} resolves once the asset is removed.
   * @method
   * @memberOf BrandingController
   */
  @Delete(":target")
  @HttpCode(204)
  async remove(@Param("target") target: string): Promise<void> {
    await this.branding.delete(target, this.context);
  }
}
