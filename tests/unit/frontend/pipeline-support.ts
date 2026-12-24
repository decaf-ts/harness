import "@angular/compiler";
import "reflect-metadata";
import { vi } from "vitest";
import { Injector, runInInjectionContext } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { Subject } from "rxjs";
import type {
  LocaleNamespaceContribution,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import { ContributionRegistry } from "../../../src/frontend/src/app/plugins/contribution-registry";
import { PluginAssetResolver } from "../../../src/frontend/src/app/plugins/plugin-asset-resolver";
import { PluginI18nService } from "../../../src/frontend/src/app/plugins/plugin-i18n.service";
import { ThemeService } from "../../../src/frontend/src/app/plugins/theme.service";

/** The mutable global scope the client services read configuration from. */
export const scope = globalThis as unknown as Record<string, unknown>;

type Listener = (event: unknown) => void;

/** A minimal DOM node that implements only what the pipeline services use. */
export class FakeNode {
  readonly tagName: string;
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly children: FakeNode[] = [];
  readonly listeners = new Map<string, Set<Listener>>();
  readonly style = {
    colorScheme: "",
    removedProperties: [] as string[],
    removeProperty(name: string): void {
      this.removedProperties.push(name);
      if (name === "color-scheme") this.colorScheme = "";
    },
  };

  isConnected = false;
  parent?: FakeNode;
  href = "";
  rel = "";
  type = "";
  name = "";
  content = "";

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  appendChild(child: FakeNode): FakeNode {
    child.parent = this;
    child.isConnected = true;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (this.parent) {
      const index = this.parent.children.indexOf(this);
      if (index >= 0) this.parent.children.splice(index, 1);
    }
    this.parent = undefined;
    this.isConnected = false;
  }

  addEventListener(type: string, listener: Listener): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set<Listener>();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  dispatch(type: string, event: unknown = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }
}

/** A fake `document` with the head/body/root nodes the services mutate. */
export class FakeDocument {
  readonly body = new FakeNode("body");
  readonly documentElement = new FakeNode("html");
  readonly head = new FakeNode("head");

  createElement(tagName: string): FakeNode {
    return new FakeNode(tagName);
  }

  links(): FakeNode[] {
    return this.head.children.filter((node) => node.tagName === "link");
  }

  themeColorMetas(): FakeNode[] {
    return this.head.children.filter(
      (node) => node.tagName === "meta" && node.name === "theme-color",
    );
  }
}

/** A fake `MediaQueryList` that records listener registration. */
export class FakeMediaQuery {
  matches: boolean;
  readonly listeners = new Set<Listener>();

  constructor(matches = false) {
    this.matches = matches;
  }

  addEventListener = vi.fn((type: string, listener: Listener): void => {
    if (type === "change") this.listeners.add(listener);
  });

  removeEventListener = vi.fn((type: string, listener: Listener): void => {
    if (type === "change") this.listeners.delete(listener);
  });

  set(matches: boolean): void {
    this.matches = matches;
    for (const listener of [...this.listeners]) {
      listener({ matches });
    }
  }
}

export interface FakeDom {
  readonly documentRef: FakeDocument;
  readonly media: FakeMediaQuery;
  restore(): void;
}

/**
 * Installs a fake document, matchMedia, and getComputedStyle on globalThis.
 * Call `restore()` before the test ends so other suites see a clean scope.
 */
export function installFakeDom(
  options: { matches?: boolean; backgroundColor?: string } = {},
): FakeDom {
  const documentRef = new FakeDocument();
  const media = new FakeMediaQuery(options.matches ?? false);
  const backgroundColor = options.backgroundColor ?? "rgb(10, 20, 30)";

  scope["document"] = documentRef;
  scope["matchMedia"] = () => media;
  scope["getComputedStyle"] = () => ({ backgroundColor });

  return {
    documentRef,
    media,
    restore() {
      delete scope["document"];
      delete scope["matchMedia"];
      delete scope["getComputedStyle"];
    },
  };
}

/** A minimal `TranslateService` double backed by observable subjects. */
export class FakeTranslateService {
  currentLang = "en";
  fallbackLang = "en";
  langs: string[] = ["en", "pt"];
  readonly setTranslation = vi.fn();
  readonly onLangChange = new Subject<{ lang: string }>();
  readonly onFallbackLangChange = new Subject<{ lang: string }>();

  getCurrentLang = (): string => this.currentLang;
  getFallbackLang = (): string => this.fallbackLang;
  getLangs = (): string[] => [...this.langs];

  use(lang: string): void {
    this.currentLang = lang;
    this.onLangChange.next({ lang });
  }

  setFallback(lang: string): void {
    this.fallbackLang = lang;
    this.onFallbackLangChange.next({ lang });
  }
}

/**
 * A contribution-registry double that tracks change listeners and lets a test
 * publish catalog/local mutations the way the real registry does.
 */
export class FakeRegistry {
  private themesValue: ThemeContribution[] = [];
  private localesValue: LocaleNamespaceContribution[] = [];
  private revision = 0;
  private readonly listeners = new Set<() => void>();

  readonly onChange = vi.fn((listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  });

  themes(): ThemeContribution[] {
    return [...this.themesValue];
  }

  localeNamespaces(): LocaleNamespaceContribution[] {
    return [...this.localesValue];
  }

  catalogRevision(): number {
    return this.revision;
  }

  listenerCount(): number {
    return this.listeners.size;
  }

  setThemes(
    next: readonly ThemeContribution[],
    revision = this.revision + 1,
  ): void {
    this.themesValue = [...next];
    this.revision = revision;
    this.publish();
  }

  setLocales(
    next: readonly LocaleNamespaceContribution[],
    revision = this.revision + 1,
  ): void {
    this.localesValue = [...next];
    this.revision = revision;
    this.publish();
  }

  publish(): void {
    for (const listener of [...this.listeners]) listener();
  }
}

/** Builds a real `ThemeService` around the supplied registry/resolver. */
export function createThemeService(
  registry: ContributionRegistry | FakeRegistry,
  assets: PluginAssetResolver = new PluginAssetResolver(),
): ThemeService {
  const injector = Injector.create({
    providers: [
      { provide: ContributionRegistry, useValue: registry },
      { provide: PluginAssetResolver, useValue: assets },
    ],
  });
  return runInInjectionContext(injector, () => new ThemeService());
}

/** Builds a real `PluginI18nService` around the supplied collaborators. */
export function createI18nService(
  registry: ContributionRegistry | FakeRegistry,
  translate: FakeTranslateService,
  assets: PluginAssetResolver = new PluginAssetResolver(),
): PluginI18nService {
  const injector = Injector.create({
    providers: [
      { provide: TranslateService, useValue: translate },
      { provide: ContributionRegistry, useValue: registry },
      { provide: PluginAssetResolver, useValue: assets },
    ],
  });
  return runInInjectionContext(injector, () => new PluginI18nService());
}

/** A JSON `Response` built from a raw body without re-serializing it. */
export function rawJsonResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "application/json" },
  });
}

/** Flushes pending microtasks and one macrotask so async merges settle. */
export async function flushAsync(turns = 6): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
}
