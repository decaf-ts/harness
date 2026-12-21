/**
 * @module harness-ui/settings/harness-preferences-api
 * @description Narrow REST contract consumed by {@link HarnessPreferencesService}.
 * @summary Declares the settings, default-model and branding calls the
 * preferences service needs so `src/ui/harness` never imports the app's
 * `HarnessApiClient`. The host application provides
 * {@link HARNESS_PREFERENCES_API} bound to its own client.
 */
import { InjectionToken } from "@angular/core";
import type { BrandingTarget } from "@decaf-ts/harness/shared";

/** Stored settings document shape read by the preferences service. */
export interface HarnessPreferencesDocument {
  id?: string;
  values: Record<string, any>;
}

/** Upload payload for one branding asset. */
export interface HarnessBrandingUpload {
  contentType: string;
  data: string;
}

/**
 * @description REST calls used by {@link HarnessPreferencesService}.
 * @interface HarnessPreferencesApi
 * @memberOf module:harness-ui/settings/harness-preferences-api
 */
export interface HarnessPreferencesApi {
  /** Read the singleton settings document. */
  settings(): Promise<HarnessPreferencesDocument>;
  /** Merge settings values through `PUT /settings`. */
  updateSettings(
    values: Record<string, any>
  ): Promise<HarnessPreferencesDocument>;
  /** Read the default provider/model quietly (`null` when absent or unavailable). */
  providerDefault(): Promise<{ provider: string; model: string } | null>;
  /** Persist the default provider/model through `PUT /providers/default`. */
  setProviderDefault(
    provider: string,
    model?: string
  ): Promise<{ provider: string; model?: string }>;
  /** Upload one branding asset as JSON base64. */
  uploadBrandingAsset(
    target: BrandingTarget,
    upload: HarnessBrandingUpload
  ): Promise<{ version: number }>;
  /** Delete one branding asset. */
  deleteBrandingAsset(target: BrandingTarget): Promise<void>;
  /** Public URL of a stored branding asset at its current version. */
  brandingAssetUrl?(target: BrandingTarget, version: number): string;
}

/** Injection token of the preferences API contract. */
export const HARNESS_PREFERENCES_API =
  new InjectionToken<HarnessPreferencesApi>("HARNESS_PREFERENCES_API");
