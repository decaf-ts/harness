/**
 * @module harness-core/ui/preferences/harness-preferences-api
 * @description Narrow REST contract consumed by {@link HarnessPreferencesService}.
 * @summary Declares the settings, default-model and branding calls the
 * preferences service needs so `plugins/core/src/ui` never imports the app's
 * `HarnessApiClient`. The host application provides
 * {@link HARNESS_PREFERENCES_API} bound to its own client.
 */
import { InjectionToken } from "@angular/core";
import type { BrandingTarget, BrandingVersions, ConnectionType } from "@decaf-ts/harness/shared";

/** Stored settings document shape read by the preferences service. */
export interface HarnessPreferencesDocument {
  id?: string;
  values: Record<string, any>;
}

/**
 * General settings the core screens read. The core plugin owns the model, the rules, the
 * defaults and the storage; the core does not import a plugin, so it names here only what it uses.
 */
export interface HarnessGeneralValues {
  /** Approval mode of new sessions; empty keeps the one of the server. */
  sessionPermission: "" | "agent" | "edits" | "auto" | "full";
  /** Language of the interface; empty keeps the one of the browser. */
  language: "" | "en" | "pt";
  /** Text size in windows narrower than 2400px, in pixels. */
  fontSize: number;
  /** Text size in windows of 2400px or more, in pixels. */
  wideFontSize: number;
  /** How much of the tool calls the conversation shows. */
  workDetail: "standard" | "detailed" | "verbose";
  /** What sending does while the agent is running. */
  busySend: "queue" | "interrupt";
  /** How the side menu of every page opens: by its button, over the page with the pointer, or always open. */
  sideMenu: "button" | "hover" | "open";
  /** What carries the updates of the page, for the plugins that declare no type. */
  connection: ConnectionType;
  /** Progress of the first-run onboarding: empty never opened, `done` finished, else the step id to continue at. */
  onboarding: string;
  /** Headline of the empty workspace chat. */
  heroHeadline: string;
  /** Badge beside the headline. */
  heroBadge: string;
  /** Product name of the shell logo. */
  harnessName: string;
  /** Browser tab title. */
  appTitle: string;
  /** Whether the desktop app keeps WebKit's GL compositing on (the DMABUF renderer stays off either way). */
  videoAcceleration: boolean;
}

/**
 * Workspace settings the core screens read; the workspaces plugin owns the model, the rules, the
 * defaults and the storage.
 */
export interface HarnessWorkspaceValues {
  /** How the sidebar renders while collapsed. */
  sidebarCollapse: "icons" | "hidden";
  /** How the sidebar header actions render. */
  sidebarActions: "icons" | "list";
  /** The chat turn rail shows once a session has more turns than this; `0` always shows it. */
  turnRailThreshold: number;
  /** Application id opened by the Workspace "Open with" button, or `null`. */
  defaultEditor: string | null;
  /** Whether a conversation can be deleted for good from its menu; off by default. */
  deleteConversations: boolean;
  /** Relative folder inside the workspace where the AI keeps documents, plans and specs. */
  workFolder: string;
}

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
 * @memberOf module:harness-core/ui/preferences/harness-preferences-api
 */
export interface HarnessPreferencesApi {
  /** Read the singleton settings document. */
  settings(): Promise<HarnessPreferencesDocument>;
  /** What applies until the workspaces plugin answers. */
  readonly workspaceDefaults: Readonly<HarnessWorkspaceValues>;
  /** Read the workspace settings. */
  workspaceSettings(): Promise<HarnessWorkspaceValues>;
  /** Save some workspace settings; the others keep their value. */
  saveWorkspaceSettings(
    values: Partial<HarnessWorkspaceValues>
  ): Promise<HarnessWorkspaceValues>;
  /** What applies until the core plugin answers, and while it is off. */
  readonly generalDefaults: Readonly<HarnessGeneralValues>;
  /** Read the general settings; rejects while the core plugin is off. */
  generalSettings(): Promise<HarnessGeneralValues>;
  /** Save some general settings; the others keep their value. */
  saveGeneralSettings(
    values: Partial<HarnessGeneralValues>
  ): Promise<HarnessGeneralValues>;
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
