import { Injectable, computed, inject, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import type { ThemeContribution } from "@decaf-ts/ui-decorators/plugin";
import { asError } from "../utils/errors";
import { ContributionRegistry } from "./contribution-registry";
import { PluginAssetResolver } from "./plugin-asset-resolver";

/** Core color scheme selected by the user or the system. */
export type HarnessColorScheme = "system" | "light" | "dark";

interface AppliedStylesheet {
  element: HTMLLinkElement;
  href: string;
}

const COLOR_SCHEMES = new Set<HarnessColorScheme>(["system", "light", "dark"]);
const DARK_ATTRIBUTE = "data-ds-dark-theme";
const SCHEME_ATTRIBUTE = "data-harness-color-scheme";
const THEME_SOURCE_ATTRIBUTE = "data-ds-theme-source";
const THEME_COLOR_META = "theme-color";

/**
 * @description Applies the core color scheme and plugin-contributed stylesheets.
 * @summary Theme contributions arrive through the contribution catalog (or a
 * local registration) and are applied as `<link data-plugin data-theme>`
 * elements on the document, in catalog order, so they cascade after the core
 * token layer. Disabling a plugin removes its entry from the catalog and the
 * matching links are removed on the next reconcile, so no stylesheet outlives
 * its contribution. Core light/dark follows `system` (media query), `light`,
 * or `dark` through the `body[data-ds-dark-theme]` attribute the copied
 * deepseek token sheets already key on.
 * @class ThemeService
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class ThemeService {
  private readonly registry = inject(ContributionRegistry);
  private readonly assets = inject(PluginAssetResolver);
  private readonly log = Logging.for("HarnessThemeService");

  private readonly applied = new Map<string, AppliedStylesheet>();
  private readonly colorSchemeSignal = signal<HarnessColorScheme>("system");
  private readonly systemDarkSignal = signal(false);
  private readonly activeThemeSignal = signal<string | null>(null);
  private unsubscribe?: () => void;
  private media?: MediaQueryList;
  private themeColorMeta?: HTMLMetaElement;
  private started = false;
  private disposed = false;

  private readonly onSystemChange = (event: MediaQueryListEvent): void => {
    this.systemDarkSignal.set(event.matches);
    if (this.colorSchemeSignal() === "system") this.applyColorScheme();
  };

  /** Active core color scheme (`system`, `light`, or `dark`). */
  readonly colorScheme = this.colorSchemeSignal.asReadonly();

  /** Optional plugin theme name filter; `null` applies every catalog theme. */
  readonly activeTheme = this.activeThemeSignal.asReadonly();

  /** Whether the effective palette is dark. */
  readonly isDark = computed(
    () =>
      this.colorSchemeSignal() === "dark" ||
      (this.colorSchemeSignal() === "system" && this.systemDarkSignal()),
  );

  /** Number of plugin stylesheets currently attached to the document. */
  readonly appliedStylesheetCount = signal(0);

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    this.attachMediaQuery();
    this.unsubscribe = this.registry.onChange(() => this.sync());
    this.sync();
    this.applyColorScheme();
  }

  /**
   * @description Sets the core color scheme and applies it immediately.
   * @param {HarnessColorScheme} scheme - the requested scheme.
   * @return {void}
   * @method
   */
  setColorScheme(scheme: HarnessColorScheme | string | null | undefined): void {
    const normalized =
      typeof scheme === "string" ? scheme.trim().toLowerCase() : "";
    const next = COLOR_SCHEMES.has(normalized as HarnessColorScheme)
      ? (normalized as HarnessColorScheme)
      : "system";
    this.colorSchemeSignal.set(next);
    this.applyColorScheme();
  }

  /**
   * @description Restricts the applied plugin themes to one theme name.
   * @summary `null` (the default) applies every catalog theme in order.
   * @param {string | null} name - the theme `name`, or `null` for all.
   * @return {void}
   * @method
   */
  setActiveTheme(name: string | null): void {
    this.activeThemeSignal.set(name && name.length ? name : null);
    this.sync();
  }

  /**
   * @description Applies the current color scheme to the document.
   * @return {void}
   * @method
   */
  applyColorScheme(): void {
    const documentRef = documentTarget();
    const body = documentRef?.body;
    if (!body) return;
    const root = documentRef.documentElement;
    const resolved = this.isDark() ? "dark" : "light";
    if (root) {
      root.style.colorScheme = resolved;
      root.setAttribute(
        THEME_SOURCE_ATTRIBUTE,
        this.colorSchemeSignal() === "system" ? "system" : resolved,
      );
    }
    if (this.isDark()) body.setAttribute(DARK_ATTRIBUTE, "");
    else body.removeAttribute(DARK_ATTRIBUTE);
    body.setAttribute(SCHEME_ATTRIBUTE, this.colorSchemeSignal());
    root?.setAttribute(SCHEME_ATTRIBUTE, this.colorSchemeSignal());
    this.refreshThemeColor();
  }

  /**
   * @description Reconciles applied stylesheets with the contribution catalog.
   * @summary Idempotent. Links are keyed by plugin, contribution, and stylesheet
   * index; unchanged links are left in place, changed URLs update `href`, and
   * links with no matching contribution are removed (plugin disable/unload).
   * @return {void}
   * @method
   */
  sync(): void {
    if (this.disposed) return;
    const documentRef = documentTarget();
    const head = documentRef?.head;
    if (!head) return;
    const active = this.activeThemeSignal();
    const revision = this.registry.catalogRevision();
    const desired = new Map<
      string,
      { contribution: ThemeContribution; href: string }
    >();
    for (const contribution of this.registry.themes()) {
      if (active && contribution.name !== active) continue;
      contribution.stylesheets.forEach((stylesheet, index) => {
        const href = this.assets.resolve(
          stylesheet,
          contribution.pluginId,
          revision,
        );
        if (!href) return;
        const key = stylesheetKey(contribution, index);
        desired.set(key, { contribution, href });
      });
    }

    for (const [key, applied] of [...this.applied.entries()]) {
      if (desired.has(key)) continue;
      applied.element.remove();
      this.applied.delete(key);
    }

    for (const [key, entry] of desired.entries()) {
      const existing = this.applied.get(key);
      if (existing) {
        if (existing.href !== entry.href) {
          existing.href = entry.href;
          existing.element.href = entry.href;
        }
        continue;
      }
      const element = documentRef.createElement("link");
      element.rel = "stylesheet";
      element.type = "text/css";
      element.href = entry.href;
      element.dataset["plugin"] = entry.contribution.pluginId ?? "local";
      element.dataset["theme"] = entry.contribution.name;
      element.dataset["contributionId"] = entry.contribution.id;
      element.dataset["catalogRevision"] = String(revision);
      element.addEventListener("error", () => {
        this.log.warn(
          `Plugin theme stylesheet failed to load: ${entry.href}`,
        );
      });
      element.addEventListener("load", () => this.refreshThemeColor());
      head.appendChild(element);
      this.applied.set(key, { element, href: entry.href });
    }

    this.appliedStylesheetCount.set(this.applied.size);
    this.refreshThemeColor();
  }

  /**
   * @description Removes every plugin stylesheet and core-scheme listener.
   * @return {void}
   * @method
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.started = false;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.detachMediaQuery();
    for (const { element } of this.applied.values()) element.remove();
    this.applied.clear();
    this.appliedStylesheetCount.set(0);
    const documentRef = documentTarget();
    const root = documentRef?.documentElement;
    root?.style.removeProperty("color-scheme");
    root?.removeAttribute(THEME_SOURCE_ATTRIBUTE);
    root?.removeAttribute(SCHEME_ATTRIBUTE);
    documentRef?.body?.removeAttribute(SCHEME_ATTRIBUTE);
    this.themeColorMeta?.remove();
    this.themeColorMeta = undefined;
  }

  private refreshThemeColor(): void {
    const documentRef = documentTarget();
    const body = documentRef?.body;
    if (!documentRef || !body) return;
    const view = globalThis as unknown as {
      getComputedStyle?: (element: Element) => CSSStyleDeclaration;
    };
    if (typeof view.getComputedStyle !== "function") return;
    let content: string;
    try {
      content = view.getComputedStyle(body).backgroundColor;
    } catch (error) {
      this.log.debug(
        `Theme color lookup failed: ${asError(error).message}`,
      );
      return;
    }
    if (!content) return;
    if (!this.themeColorMeta) {
      const meta = documentRef.createElement("meta");
      meta.name = THEME_COLOR_META;
      this.themeColorMeta = meta;
    }
    this.themeColorMeta.content = content;
    if (!this.themeColorMeta.isConnected) {
      documentRef.head.appendChild(this.themeColorMeta);
    }
  }

  private attachMediaQuery(): void {
    if (this.media) return;
    const view = globalThis as unknown as {
      matchMedia?: (query: string) => MediaQueryList;
    };
    if (typeof view.matchMedia !== "function") return;
    try {
      this.media = view.matchMedia("(prefers-color-scheme: dark)");
      this.systemDarkSignal.set(this.media.matches);
      this.media.addEventListener?.("change", this.onSystemChange);
    } catch (error) {
      this.log.debug(
        `Color-scheme media query unavailable: ${asError(error).message}`,
      );
    }
  }

  private detachMediaQuery(): void {
    this.media?.removeEventListener?.("change", this.onSystemChange);
    this.media = undefined;
  }
}

function stylesheetKey(contribution: ThemeContribution, index: number): string {
  return `${contribution.pluginId ?? "local"}:${contribution.id}:${index}`;
}

function documentTarget(): Document | undefined {
  const scope = globalThis as unknown as { document?: Document };
  const documentRef = scope.document;
  if (!documentRef?.head || !documentRef.createElement) return undefined;
  return documentRef;
}
