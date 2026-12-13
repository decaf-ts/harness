import { Injectable, computed, inject, signal } from "@angular/core";
import { Logging } from "@decaf-ts/logging";
import type { ThemeContribution } from "@decaf-ts/ui-decorators/plugin";
import { asError } from "../utils/errors";
import { ContributionRegistry } from "./contribution-registry";
import { PluginAssetResolver } from "./plugin-asset-resolver";
import {
  ACTIVE_THEME_ATTRIBUTE,
  validateThemeCss,
} from "./theme-token-policy";

/** Core color scheme selected by the user or the system. */
export type HarnessColorScheme = "system" | "light" | "dark";

interface AppliedStylesheet {
  element: HTMLLinkElement;
  href: string;
}

const COLOR_SCHEMES = new Set<HarnessColorScheme>(["system", "light", "dark"]);
const COLOR_SCHEME_STORAGE_KEY = "harness.color-scheme";
const DARK_ATTRIBUTE = "data-ds-dark-theme";
const SCHEME_ATTRIBUTE = "data-harness-color-scheme";
const THEME_SOURCE_ATTRIBUTE = "data-ds-theme-source";
const THEME_COLOR_META = "theme-color";

/**
 * @description Applies the core color scheme and plugin-contributed stylesheets.
 * @summary Theme contributions arrive through the contribution catalog (or a
 * local registration) and are applied as `<link data-plugin data-theme>` (plus
 * the explicit `data-plugin-id` / `data-theme-id` identity) elements on the
 * document, in catalog order, so they cascade after the core token layer.
 * Disabling a plugin removes its entry from the catalog and the matching links
 * are removed on the next reconcile, so no stylesheet outlives its
 * contribution. `html[data-harness-plugin-theme]` names exactly one active
 * theme; only that theme's `:root[data-harness-plugin-theme="<id>"]` rules can
 * override the allowlisted host token families. Core light/dark follows
 * `system` (media query), `light`, or `dark` through the
 * `body[data-ds-dark-theme]` attribute the copied deepseek token sheets
 * already key on.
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
  private readonly activeThemeIdSignal = signal<string | null>(null);
  private unsubscribe?: () => void;
  private media?: MediaQueryList;
  private themeColorMeta?: HTMLMetaElement;
  private activeThemeSeen = false;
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

  /**
   * Theme id exposed through `html[data-harness-plugin-theme]`. Exactly one
   * theme may override allowlisted host tokens at a time; `null` means no
   * theme is active for host-token overrides.
   */
  readonly activeThemeId = this.activeThemeIdSignal.asReadonly();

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
    this.restoreColorScheme();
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
    this.persistColorScheme(next);
  }

  private restoreColorScheme(): void {
    const stored = readStorage(COLOR_SCHEME_STORAGE_KEY);
    if (stored && COLOR_SCHEMES.has(stored as HarnessColorScheme)) {
      this.colorSchemeSignal.set(stored as HarnessColorScheme);
    }
  }

  private persistColorScheme(scheme: HarnessColorScheme): void {
    writeStorage(COLOR_SCHEME_STORAGE_KEY, scheme);
  }

  /**
   * @description Restricts the applied plugin themes and sets the active theme.
   * @summary Accepts a theme `id` first and falls back to a theme `name` for
   * compatibility with the previous name-only filter. A match filters the
   * attached stylesheets to that theme's name and exposes its id through
   * `html[data-harness-plugin-theme]`, so only its host-token overrides apply.
   * `null` (the default) clears the filter and the active-theme selector.
   * @param {string | null} themeIdOrName - the theme id/name, or `null`.
   * @return {void}
   * @method
   */
  setActiveTheme(themeIdOrName: string | null): void {
    const value = normalizeThemeKey(themeIdOrName);
    if (!value) {
      this.activeThemeSignal.set(null);
      this.setActiveThemeId(null);
      this.sync();
      return;
    }
    const match = this.findTheme(value);
    this.activeThemeSignal.set(match ? match.name : value);
    this.setActiveThemeId(match ? match.id : value);
    this.sync();
  }

  /**
   * @description Explicitly sets the active theme id for host-token overrides.
   * @summary Sets `html[data-harness-plugin-theme="<id>"]` and keeps the
   * theme's stylesheet attached even when a legacy name filter excludes it. It
   * does not change the catalog name filter used by {@link setActiveTheme}.
   * Pass `null` to clear the selector without changing the link filter.
   * @param {string | null} themeId - the theme id, or `null` to clear.
   * @return {void}
   * @method
   */
  activateTheme(themeId: string | null): void {
    this.setActiveThemeId(normalizeThemeKey(themeId));
    this.sync();
  }

  /**
   * @description Deactivates host-token overrides.
   * @summary Clears `html[data-harness-plugin-theme]`; every plugin stylesheet
   * stays attached, so plugin-owned DOM styling keeps working, but no theme
   * can override host tokens until one is activated again.
   * @return {void}
   * @method
   */
  deactivateTheme(): void {
    this.setActiveThemeId(null);
    this.sync();
  }

  private setActiveThemeId(themeId: string | null): void {
    this.activeThemeIdSignal.set(themeId);
    this.activeThemeSeen = false;
    const root = documentTarget()?.documentElement;
    if (!root) return;
    if (themeId) {
      root.setAttribute(ACTIVE_THEME_ATTRIBUTE, themeId);
      if (root.dataset) root.dataset["harnessPluginTheme"] = themeId;
    } else {
      root.removeAttribute(ACTIVE_THEME_ATTRIBUTE);
      if (root.dataset) delete root.dataset["harnessPluginTheme"];
    }
  }

  private findTheme(themeIdOrName: string): ThemeContribution | undefined {
    const themes = this.registry.themes();
    return (
      themes.find((contribution) => contribution.id === themeIdOrName) ??
      themes.find((contribution) => contribution.name === themeIdOrName)
    );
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
   * The explicitly active theme id always keeps its stylesheet attached, even
   * when a legacy name filter would exclude it, so its host-token overrides
   * stay available. If the active theme disappears from the catalog (plugin
   * disable/uninstall) the active-theme selector is cleared.
   * @return {void}
   * @method
   */
  sync(): void {
    if (this.disposed) return;
    const documentRef = documentTarget();
    const head = documentRef?.head;
    if (!head) return;
    const allThemes = this.registry.themes();
    const activeId = this.activeThemeIdSignal();
    const activePresent =
      !!activeId &&
      allThemes.some((contribution) => contribution.id === activeId);
    if (activeId && this.activeThemeSeen && !activePresent) {
      this.log.warn(
        `Active plugin theme "${activeId}" disappeared from the catalog; clearing the active-theme selector.`,
      );
      this.setActiveThemeId(null);
    } else if (activePresent) {
      this.activeThemeSeen = true;
    }
    const active = this.activeThemeSignal();
    const revision = this.registry.catalogRevision();
    const desired = new Map<
      string,
      { contribution: ThemeContribution; href: string }
    >();
    for (const contribution of allThemes) {
      const isActive = contribution.id === this.activeThemeIdSignal();
      if (active && contribution.name !== active && !isActive) continue;
      contribution.stylesheets.forEach((stylesheet, index) => {
        const href = this.assets.resolveStylesheet(
          stylesheet,
          contribution.pluginId,
          revision,
        );
        if (!href) {
          this.log.warn(
            `Blocked plugin theme stylesheet "${stylesheet}" from ${contribution.pluginId ?? "local"}: it is not an http(s) same-origin URL`,
          );
          return;
        }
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
      element.dataset["pluginId"] = entry.contribution.pluginId ?? "local";
      element.dataset["theme"] = entry.contribution.name;
      element.dataset["themeId"] = entry.contribution.id;
      element.dataset["contributionId"] = entry.contribution.id;
      element.dataset["catalogRevision"] = String(revision);
      element.addEventListener("error", () => {
        this.log.warn(
          `Plugin theme stylesheet failed to load: ${entry.href}`,
        );
      });
      element.addEventListener("load", () => {
        this.enforceThemeTokenPolicy(element, entry.contribution);
        this.refreshThemeColor();
      });
      head.appendChild(element);
      this.applied.set(key, { element, href: entry.href });
    }

    this.appliedStylesheetCount.set(this.applied.size);
    this.refreshThemeColor();
  }

  /**
   * @description Enforces the host-token allowlist on a loaded theme stylesheet.
   * @summary Author-time validation is advisory: a plugin can still ship
   * unscoped `:root` rules or non-allowlisted host tokens. Once a same-origin
   * stylesheet loads, its `cssRules` are readable; this rescans them with
   * {@link validateThemeCss} and detaches the link when it reports an error, so
   * the runtime refuses a policy-violating theme instead of letting it restyle
   * the host. The policy is fail-secure: if reading `cssRules` throws because
   * the sheet is cross-origin (unreadable), the link is detached rather than
   * trusted.
   * @param {HTMLLinkElement} element - the attached stylesheet link.
   * @param {ThemeContribution} contribution - the owning theme contribution.
   * @return {void}
   * @method
   */
  private enforceThemeTokenPolicy(
    element: HTMLLinkElement,
    contribution: ThemeContribution,
  ): void {
    const sheet = (element as HTMLLinkElement & { sheet?: CSSStyleSheet | null })
      .sheet;
    if (!sheet) return;
    let css: string;
    try {
      css = Array.from(sheet.cssRules ?? [])
        .map((rule) => rule.cssText)
        .join("\n");
    } catch {
      this.log.error(
        `Plugin theme "${contribution.id}" stylesheet rules are unreadable (cross-origin); detaching its stylesheet.`,
      );
      this.detachStylesheet(element);
      return;
    }
    if (!css) return;
    const validation = validateThemeCss(css, {
      themeId: contribution.id,
      pluginId: contribution.pluginId,
    });
    if (validation.valid) return;
    this.log.error(
      `Plugin theme "${contribution.id}" violates the host token policy (${validation.errors
        .map((issue) => issue.code)
        .join(", ")}); detaching its stylesheet.`,
    );
    this.detachStylesheet(element);
  }

  /**
   * @description Removes a detached theme stylesheet from the document and bookkeeping.
   * @summary Detaches the `<link>` element, drops the matching entry from the
   * applied-stylesheet map, and refreshes the applied count so later reloads do
   * not treat the rejected sheet as still attached.
   * @param {HTMLLinkElement} element The stylesheet link to detach.
   * @return {void}
   * @method
   */
  private detachStylesheet(element: HTMLLinkElement): void {
    element.remove();
    for (const [key, applied] of [...this.applied.entries()]) {
      if (applied.element === element) this.applied.delete(key);
    }
    this.appliedStylesheetCount.set(this.applied.size);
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
    this.activeThemeIdSignal.set(null);
    this.activeThemeSignal.set(null);
    const documentRef = documentTarget();
    const root = documentRef?.documentElement;
    root?.style.removeProperty("color-scheme");
    root?.removeAttribute(THEME_SOURCE_ATTRIBUTE);
    root?.removeAttribute(SCHEME_ATTRIBUTE);
    root?.removeAttribute(ACTIVE_THEME_ATTRIBUTE);
    if (root?.dataset) delete root.dataset["harnessPluginTheme"];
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

function normalizeThemeKey(value: string | null | undefined): string | null {
  const normalized = typeof value === "string" ? value.trim() : "";
  return normalized.length ? normalized : null;
}

function documentTarget(): Document | undefined {
  const scope = globalThis as unknown as { document?: Document };
  const documentRef = scope.document;
  if (!documentRef?.head || !documentRef.createElement) return undefined;
  return documentRef;
}

function storage(): Storage | undefined {
  try {
    const scope = globalThis as unknown as { localStorage?: Storage };
    return scope.localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

function readStorage(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    // Private mode / quota: persistence is best-effort, the live scheme still applies.
  }
}
