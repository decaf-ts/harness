/**
 * @module harness-ui/settings/harness-preferences-api
 * @description Narrow REST contract consumed by {@link HarnessPreferencesService}.
 * @summary Declares the settings, default-model and branding calls the
 * preferences service needs so `src/ui/harness` never imports the app's
 * `HarnessApiClient`. The host application provides
 * {@link HARNESS_PREFERENCES_API} bound to its own client.
 */
import { InjectionToken } from "@angular/core";
import type { BrandingTarget, BrandingVersions } from "@decaf-ts/harness/shared";

/** Stored settings document shape read by the preferences service. */
export interface HarnessPreferencesDocument {
  id?: string;
  values: Record<string, any>;
}

/**
 * General settings the core screens read. The settings plugin owns the model, the rules and the
 * storage; the core does not import a plugin, so it names here only what it uses.
 */
export interface HarnessGeneralValues {
  /** Approval mode of new sessions; empty keeps the one of the server. */
  sessionPermission: "" | "agent" | "edits" | "auto" | "full";
  /** Language of the interface; empty keeps the one of the browser. */
  language: "" | "en" | "pt";
  /** Text size of the conversation, in pixels. */
  fontSize: number;
  /** How much of the tool calls the conversation shows. */
  workDetail: "standard" | "detailed" | "verbose";
  /** What sending does while the agent is running. */
  busySend: "queue" | "interrupt";
  /** Headline of the empty workspace chat. */
  heroHeadline: string;
  /** Badge beside the headline. */
  heroBadge: string;
  /** Product name of the shell logo. */
  harnessName: string;
  /** Browser tab title. */
  appTitle: string;
}

/** What applies until the settings plugin answers, and while it is off. */
export const DEFAULT_HARNESS_GENERAL_VALUES: Readonly<HarnessGeneralValues> = {
  sessionPermission: "",
  language: "",
  fontSize: 14,
  workDetail: "standard",
  busySend: "queue",
  heroHeadline: "",
  heroBadge: "",
  harnessName: "",
  appTitle: "",
};

/** Branding texts and the versions of the stored images. */
export type HarnessBranding = Pick<
  HarnessGeneralValues,
  "heroHeadline" | "heroBadge" | "harnessName" | "appTitle"
> &
  BrandingVersions;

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
  /** Read the general settings; rejects while the settings plugin is off. */
  generalSettings(): Promise<HarnessGeneralValues>;
  /** Save some general settings; the others keep their value. */
  saveGeneralSettings(
    values: Partial<HarnessGeneralValues>
  ): Promise<HarnessGeneralValues>;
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
