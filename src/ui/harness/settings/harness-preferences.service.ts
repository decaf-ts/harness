/**
 * @module harness-ui/settings/harness-preferences.service
 * @description Root preferences store for the general, workspace and branding settings.
 * @summary Loads the `preferences`, `workspace` and `branding` groups from `GET /settings`
 * once at boot, saves whole groups through `PUT /settings`, stores the default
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
  DEFAULT_BRANDING_SETTINGS,
  DEFAULT_DOCUMENT_TITLE,
  DEFAULT_GENERAL_PREFERENCES,
  DEFAULT_WORKSPACE_PREFERENCES,
  INTERFACE_LANGUAGES,
  normalizeBrandingSettings,
  normalizeGeneralPreferences,
  normalizeWorkspacePreferences,
  resolveBrandingDocumentTitle,
} from "@decaf-ts/harness/shared";
import type {
  BrandingSettings,
  BrandingTarget,
  GeneralPreferencesValues,
  InterfaceLanguage,
  WorkspacePreferences,
} from "@decaf-ts/harness/shared";
import { HARNESS_PREFERENCES_API } from "./harness-preferences-api";

export { DEFAULT_DOCUMENT_TITLE };
/** Attribute marking the branding-managed favicon link. */
const BRAND_FAVICON_ATTR = "data-harness-brand-favicon";

/**
 * @description Shared preferences and branding state of the harness client.
 * @class HarnessPreferencesService
 * @memberOf module:harness-ui/settings/harness-preferences.service
 */
@Injectable({ providedIn: "root" })
export class HarnessPreferencesService {
  private readonly api = inject(HARNESS_PREFERENCES_API);
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });

  /** Current workspace preferences group. */
  readonly workspace = signal<WorkspacePreferences>({
    ...DEFAULT_WORKSPACE_PREFERENCES,
  });
  /** Current branding settings group. */
  /** General preferences (`preferences` group of the settings). */
  readonly general = signal<GeneralPreferencesValues>({
    ...DEFAULT_GENERAL_PREFERENCES,
  });
  readonly branding = signal<BrandingSettings>({
    ...DEFAULT_BRANDING_SETTINGS,
  });
  /** Current default provider/model selection, or `null`. */
  readonly defaultProvider = signal<{ provider: string; model: string } | null>(
    null
  );
  /** Version of the stored logo asset (`0` when unset). */
  readonly logoVersion = computed(() => this.branding().logoVersion);
  /** Version of the stored favicon asset (`0` when unset). */
  readonly faviconVersion = computed(() => this.branding().faviconVersion);
  /** URL of the stored logo at its current version, or `null` at version 0. */
  readonly logoUrl = computed(() => {
    const version = this.logoVersion();
    return version > 0 ? this.assetUrl("logo", version) : null;
  });

  /** The server answered: from here on a language change is a choice of the user. */
  private generalLoaded = false;
  private loadPromise: Promise<void> | null = null;
  private titleObserver: MutationObserver | null = null;

  constructor() {
    void this.refresh();
    effect(() => {
      const branding = this.branding();
      this.applyDocumentBranding(branding);
    });
    effect(() => {
      const { language } = this.general();
      if (language) untracked(() => this.applyLanguage(language));
    });
    // The language button of the sidebar changes the same preference.
    const languages = this.translate?.onLangChange?.subscribe(({ lang }) => {
      if (!this.generalLoaded || lang === this.general().language) return;
      if (!(INTERFACE_LANGUAGES as readonly string[]).includes(lang)) return;
      void this.saveGeneral({ language: lang as InterfaceLanguage }).catch(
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
  }

  /**
   * @description Load the `workspace` and `branding` groups and default model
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
    try {
      const document = await this.api.settings();
      this.workspace.set(
        normalizeWorkspacePreferences(document?.values?.["workspace"])
      );
      this.branding.set(
        normalizeBrandingSettings(document?.values?.["branding"])
      );
      this.general.set(
        normalizeGeneralPreferences(document?.values?.["preferences"])
      );
      this.generalLoaded = true;
    } catch {
      // Settings unavailable: keep the defaults.
    }
    try {
      const selected = await this.api.providerDefault();
      this.defaultProvider.set(selected);
    } catch {
      this.defaultProvider.set(null);
    }
  }

  /**
   * @description Normalise and save the workspace preferences group
   * @summary Sends the whole group including `defaultEditor`; an empty editor
   * selection is stored as `null`.
   * @param {Partial<WorkspacePreferences>} values - submitted workspace values.
   * @return {Promise<WorkspacePreferences>} the stored group.
   * @method
   */
  async saveWorkspace(
    values: Partial<WorkspacePreferences>
  ): Promise<WorkspacePreferences> {
    const current = this.workspace();
    const payload: WorkspacePreferences = {
      sidebarCollapse: values.sidebarCollapse ?? current.sidebarCollapse,
      sidebarActions: values.sidebarActions ?? current.sidebarActions,
      workFolder: values.workFolder ?? current.workFolder,
      turnRailThreshold: values.turnRailThreshold ?? current.turnRailThreshold,
      defaultEditor:
        values.defaultEditor === undefined
          ? current.defaultEditor
          : values.defaultEditor || null,
    };
    // The server validates the group; an invalid value rejects with 400 here.
    const document = await this.api.updateSettings({ workspace: payload });
    const stored = normalizeWorkspacePreferences(
      document?.values?.["workspace"] ?? payload
    );
    this.workspace.set(stored);
    return stored;
  }

  /**
   * @description Persist general preferences through `PUT /settings`
   * @param {Partial<GeneralPreferencesValues>} values - fields to change.
   * @return {Promise<GeneralPreferencesValues>} the stored group.
   * @method
   */
  async saveGeneral(
    values: Partial<GeneralPreferencesValues>
  ): Promise<GeneralPreferencesValues> {
    const preferences = { ...this.general(), ...values };
    // The server validates the group; an invalid value rejects with 400 here.
    const document = await this.api.updateSettings({ preferences });
    const stored = normalizeGeneralPreferences(
      document?.values?.["preferences"] ?? preferences
    );
    this.general.set(stored);
    return stored;
  }

  /**
   * @description Save the branding text fields
   * @summary Sends the whole branding group; the server keeps the stored asset
   * versions and returns the normalised document.
   * @param {Partial<BrandingSettings>} values - submitted branding values.
   * @return {Promise<BrandingSettings>} the stored group.
   * @method
   */
  async saveBranding(
    values: Partial<BrandingSettings>
  ): Promise<BrandingSettings> {
    const current = this.branding();
    const payload: BrandingSettings = {
      heroHeadline: values.heroHeadline ?? current.heroHeadline,
      heroBadge: values.heroBadge ?? current.heroBadge,
      harnessName: values.harnessName ?? current.harnessName,
      appTitle: values.appTitle ?? current.appTitle,
      logoVersion: current.logoVersion,
      faviconVersion: current.faviconVersion,
    };
    const document = await this.api.updateSettings({ branding: payload });
    const stored = document?.values?.["branding"]
      ? normalizeBrandingSettings(document.values["branding"])
      : payload;
    this.branding.set(stored);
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
    const stored = await this.api.setProviderDefault(provider, model);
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

  private patchVersion(target: BrandingTarget, version: number): void {
    this.branding.update((current) => ({
      ...current,
      ...(target === "logo"
        ? { logoVersion: version }
        : { faviconVersion: version }),
    }));
  }

  /** Apply the document title and favicon link for a branding snapshot. */
  private applyDocumentBranding(branding: BrandingSettings): void {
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
