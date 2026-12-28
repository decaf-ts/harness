/**
 * @module harness-core/ui/preferences/harness-preferences.service
 * @description Root preferences store for the general, workspace and branding settings.
 * @summary Loads the asset versions from `GET /settings`, the workspace settings from the workspaces
 * plugin and the general settings from the core plugin once at boot, saves them, stores the default
 * provider/model through `PUT /providers/default`, uploads and removes the
 * logo/favicon assets, and drives the document title and favicon link from
 * Angular effects. Readers inject this singleton so saves made in Settings
 * update every surface without a reload.
 */
import {
  DestroyRef,
  Injectable,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { Router } from "@angular/router";
import type { NavigationEnd } from "@angular/router";
import { DCF_LANG_STORAGE_KEY, NgxStorage } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import {
  DEFAULT_DOCUMENT_TITLE,
  brandingVersions,
  resolveBrandingDocumentTitle,
} from "@decaf-ts/harness/shared";
import type {
  BrandingTarget,
  BrandingVersions,
} from "@decaf-ts/harness/shared";
import { HARNESS_PREFERENCES_API } from "./harness-preferences-api";
import { HARNESS_PROVIDERS_API } from "./harness-providers-api";
import type {
  HarnessBranding,
  HarnessGeneralValues,
  HarnessWorkspaceValues,
} from "./harness-preferences-api";

export { DEFAULT_DOCUMENT_TITLE };
/** Attribute marking the branding-managed favicon link. */
const BRAND_FAVICON_ATTR = "data-harness-brand-favicon";

/** Variable each text size is written to on `<html>`; `variables.css` picks one by the width of the window. */
const FONT_SIZE_VARIABLES = {
  fontSize: "--dcf-font-size-narrow",
  wideFontSize: "--dcf-font-size-wide",
} as const;
const FONT_SIZES = Object.keys(FONT_SIZE_VARIABLES) as (keyof typeof FONT_SIZE_VARIABLES)[];

/** First language of the browser the interface has, else English. */
function browserLanguage(): "en" | "pt" {
  const tags = typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
  for (const tag of tags) {
    const language = tag.toLowerCase().split("-")[0];
    if (language === "en" || language === "pt") return language;
  }
  return "en";
}

/**
 * @description Shared preferences and branding state of the harness client.
 * @class HarnessPreferencesService
 * @memberOf module:harness-core/ui/preferences/harness-preferences.service
 */
@Injectable({ providedIn: "root" })
export class HarnessPreferencesService {
  private readonly api = inject(HARNESS_PREFERENCES_API);
  private readonly providers = inject(HARNESS_PROVIDERS_API);
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });

  /** Workspace settings, kept by the workspaces plugin. */
  readonly workspace = signal<HarnessWorkspaceValues>({ ...this.api.workspaceDefaults });
  /** General settings, kept by the core plugin. */
  readonly general = signal<HarnessGeneralValues>({ ...this.api.generalDefaults });
  /** Default of each workspace setting, given by the application. */
  readonly workspaceDefaults = this.api.workspaceDefaults;
  /** Default of each general setting, given by the application. */
  readonly generalDefaults = this.api.generalDefaults;
  private readonly versions = signal<BrandingVersions>(brandingVersions(undefined));
  /** Branding texts and asset versions. */
  readonly branding = computed<HarnessBranding>(() => {
    const { heroHeadline, heroBadge, harnessName, appTitle } = this.general();
    return { heroHeadline, heroBadge, harnessName, appTitle, ...this.versions() };
  });
  /** Current default provider/model selection, or `null`. */
  readonly defaultProvider = signal<{ provider: string; model: string } | null>(
    null
  );
  /** Version of the stored logo asset (`0` when unset). */
  readonly logoVersion = computed(() => this.versions().logoVersion);
  /** Version of the stored favicon asset (`0` when unset). */
  readonly faviconVersion = computed(() => this.versions().faviconVersion);
  /** URL of the stored logo at its current version, or `null` at version 0. */
  readonly logoUrl = computed(() => {
    const version = this.logoVersion();
    return version > 0 ? this.assetUrl("logo", version) : null;
  });

  /** The server answered: from here on a language change is a choice of the user. */
  private readonly generalRead = signal(false);
  /**
   * Whether the general settings were read from the server.
   * @summary `false` while the read is in flight and when it failed: the values of {@link general} are
   * then only the defaults, so an unread setting is not mistaken for an empty one. A first-start rule
   * that depends on an empty `onboarding` waits for this flag.
   */
  readonly generalLoaded = this.generalRead.asReadonly();
  /** Settles with the first load, so a reader can wait for the stored values. */
  readonly loaded: Promise<void>;
  /**
   * Settles as soon as the general settings answered (or failed), without waiting for the other
   * settings: a first-start rule looks at `onboarding` before anything else.
   */
  readonly generalReady: Promise<void>;
  private generalSettling: Promise<void> | null = null;
  private loadPromise: Promise<void> | null = null;
  private titleObserver: MutationObserver | null = null;

  constructor() {
    this.generalReady = this.readGeneral();
    this.loaded = this.refresh();
    effect(() => {
      const branding = this.branding();
      this.applyDocumentBranding(branding);
    });
    effect(() => {
      const { language } = this.general();
      // Before the server answers, an empty language is not yet the choice of following the browser.
      if (language || this.generalLoaded())
        untracked(() => this.applyLanguage(language || browserLanguage()));
    });
    effect(() => {
      const general = this.general();
      untracked(() => this.applyFontSizes(general));
    });
    // The language button of the sidebar changes the same preference.
    const languages = this.translate?.onLangChange?.subscribe(({ lang }) => {
      if (!this.generalLoaded() || lang === (this.general().language || browserLanguage())) return;
      if (lang !== "en" && lang !== "pt") return;
      void this.saveGeneral({ language: lang }).catch(
        () => undefined
      );
    });
    this.destroyRef?.onDestroy(() => languages?.unsubscribe());
    this.installTitleGuard();
    if (this.router) {
      const subscription = this.router.events.subscribe((event) => {
        if ((event as NavigationEnd)?.constructor?.name === "NavigationEnd") {
          queueMicrotask(() => this.applyDocumentBranding(this.branding()));
        }
      });
      this.destroyRef?.onDestroy(() => subscription.unsubscribe());
    }
    this.destroyRef?.onDestroy(() => {
      this.titleObserver?.disconnect();
      this.titleObserver = null;
    });
    this.destroyRef?.onDestroy(() => {
      if (typeof document === "undefined") return;
      // Specs share the document: drop the inline overrides when the service dies.
      for (const field of FONT_SIZES) document.documentElement.style.removeProperty(FONT_SIZE_VARIABLES[field]);
    });
  }

  /**
   * @description Load the workspace settings, the asset versions, the general settings and default model
   * @summary Quietly keeps the defaults when the settings read fails.
   * @return {Promise<void>} resolves once the first load settles.
   * @method
   */
  refresh(): Promise<void> {
    if (!this.loadPromise) {
      this.loadPromise = this.load().finally(() => {
        this.loadPromise = null;
      });
    }
    return this.loadPromise;
  }

  private async load(): Promise<void> {
    await Promise.all([this.readSettings(), this.readWorkspace(), this.readGeneral(), this.readDefault()]);
  }

  /**
   * Reads the general settings alone; a failure keeps `generalLoaded` false and the defaults.
   * The settled promise is dropped, so a later `refresh()` reads the general settings again, while
   * callers during one load share the read in flight (`generalReady`).
   */
  private readGeneral(): Promise<void> {
    if (!this.generalSettling) {
      this.generalSettling = this.readGeneralNow().finally(() => {
        this.generalSettling = null;
      });
    }
    return this.generalSettling;
  }

  private async readGeneralNow(): Promise<void> {
    try {
      const general = await this.api.generalSettings();
      this.generalRead.set(true);
      this.general.set(general);
    } catch {
      // The core plugin is off: keep the defaults.
    }
  }

  private async readSettings(): Promise<void> {
    try {
      const document = await this.api.settings();
      this.versions.set(brandingVersions(document?.values?.["branding"]));
    } catch {
      // Settings unavailable: keep the defaults.
    }
  }

  private async readWorkspace(): Promise<void> {
    try {
      this.workspace.set(await this.api.workspaceSettings());
    } catch {
      // Not answered: keep the defaults.
    }
  }

  private async readDefault(): Promise<void> {
    try {
      const selected = await this.providers.providerDefault();
      this.defaultProvider.set(selected);
    } catch {
      this.defaultProvider.set(null);
    }
  }

  /**
   * @description Save some workspace settings; the server keeps the others
   * @param {Partial<HarnessWorkspaceValues>} values - fields to change.
   * @return {Promise<HarnessWorkspaceValues>} the stored settings.
   * @method
   */
  async saveWorkspace(
    values: Partial<HarnessWorkspaceValues>
  ): Promise<HarnessWorkspaceValues> {
    // The server validates the fields; an invalid value rejects with 400 here.
    const stored = await this.api.saveWorkspaceSettings(values);
    this.workspace.set(stored);
    return stored;
  }

  /**
   * @description Save some general settings; the server keeps the others
   * @param {Partial<HarnessGeneralValues>} values - fields to change.
   * @return {Promise<HarnessGeneralValues>} the stored settings.
   * @method
   */
  async saveGeneral(
    values: Partial<HarnessGeneralValues>
  ): Promise<HarnessGeneralValues> {
    // The server validates the fields; an invalid value rejects with 400 here.
    const stored = await this.api.saveGeneralSettings(values);
    this.general.set(stored);
    return stored;
  }

  /**
   * @description Store the default provider and model
   * @param {string} provider - provider id.
   * @param {string} model - model id.
   * @return {Promise<void>} resolves once stored.
   * @method
   */
  async saveDefaultProvider(provider: string, model: string): Promise<void> {
    const stored = await this.providers.setProviderDefault(provider, model);
    this.defaultProvider.set({
      provider: stored?.provider ?? provider,
      model: stored?.model ?? model,
    });
  }

  /**
   * @description Upload one branding asset and bump its version signal
   * @param {BrandingTarget} target - `logo` or `favicon`.
   * @param {string} contentType - image media type.
   * @param {string} data - base64 payload (no data URL prefix).
   * @return {Promise<number>} the new version.
   * @method
   */
  async uploadBrandingAsset(
    target: BrandingTarget,
    contentType: string,
    data: string
  ): Promise<number> {
    const response = await this.api.uploadBrandingAsset(target, {
      contentType,
      data,
    });
    const version = Number(response?.version ?? 0);
    this.patchVersion(target, version);
    return version;
  }

  /**
   * @description Remove one branding asset and reset its version signal to 0
   * @param {BrandingTarget} target - `logo` or `favicon`.
   * @return {Promise<void>} resolves once removed.
   * @method
   */
  async removeBrandingAsset(target: BrandingTarget): Promise<void> {
    await this.api.deleteBrandingAsset(target);
    this.patchVersion(target, 0);
  }

  /**
   * @description Current URL of a branding asset at a version
   * @param {BrandingTarget} target - `logo` or `favicon`.
   * @param {number} version - asset version.
   * @return {string} the asset URL.
   * @method
   */
  assetUrl(target: BrandingTarget, version: number): string {
    if (typeof this.api.brandingAssetUrl === "function") {
      return this.api.brandingAssetUrl(target, version);
    }
    return `/branding/${target}?v=${version}`;
  }

  /** Uses the preferred language, and keeps it for the next start of the page. */
  private applyLanguage(language: string): void {
    if (!this.translate) return;
    if (this.translate.currentLang !== language) this.translate.use(language);
    void Promise.resolve(NgxStorage.set(DCF_LANG_STORAGE_KEY, language)).catch(
      () => undefined
    );
  }

  /**
   * @description Drive the base font size of the whole application from the general settings
   * @summary Writes one variable for each range of window widths on `<html>`, in `rem`, so the browser's own font size
   * keeps working. `variables.css` picks the one of the window for `--dcf-font-size`, from which the library derives its
   * whole text scale, and keeps a touch screen at 16px or more. A default removes its inline value. Called with
   * the saved sizes as soon as the settings answer.
   * @param {HarnessGeneralValues} general - the settings, with the sizes in pixels.
   * @method
   */
  private applyFontSizes(general: HarnessGeneralValues): void {
    if (typeof document === "undefined") return;
    const { style } = document.documentElement;
    for (const field of FONT_SIZES) {
      if (general[field] === this.generalDefaults[field]) style.removeProperty(FONT_SIZE_VARIABLES[field]);
      else style.setProperty(FONT_SIZE_VARIABLES[field], `${general[field] / 16}rem`);
    }
  }

  private patchVersion(target: BrandingTarget, version: number): void {
    this.versions.update((current) => ({
      ...current,
      ...(target === "logo"
        ? { logoVersion: version }
        : { faviconVersion: version }),
    }));
  }

  /** Apply the document title and favicon link for a branding snapshot. */
  private applyDocumentBranding(branding: HarnessBranding): void {
    if (typeof document === "undefined") return;
    const title = resolveBrandingDocumentTitle(branding.appTitle);
    if (document.title !== title) document.title = title;
    let link = document.head.querySelector<HTMLLinkElement>(
      `link[${BRAND_FAVICON_ATTR}]`
    );
    if (branding.faviconVersion > 0) {
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        link.setAttribute(BRAND_FAVICON_ATTR, "true");
        document.head.appendChild(link);
      }
      const href = this.assetUrl("favicon", branding.faviconVersion);
      if (link.getAttribute("href") !== href) link.setAttribute("href", href);
      return;
    }
    if (link) link.remove();
  }

  /** Keep the branding title even when a route rewrites `document.title`. */
  private installTitleGuard(): void {
    if (typeof document === "undefined") return;
    if (typeof MutationObserver === "undefined") return;
    const target = document.head ?? document.documentElement;
    if (!target) return;
    this.titleObserver = new MutationObserver(() => {
      this.applyDocumentBranding(this.branding());
    });
    this.titleObserver.observe(target, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
}
