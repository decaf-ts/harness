import { Logging } from "@decaf-ts/logging";
import { HarnessError } from "@decaf-ts/harness/shared";

const log = Logging.for("HarnessLocaleRuntime");

export const FALLBACK_LOCALE = "en";
export const COMMON_NS = "common";
export const LOCALE_ID_PATTERN = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u;

export interface LocaleDefinition {
  readonly id: string;
  readonly label: string;
  readonly fallback?: string;
}

export interface LocaleSnapshot {
  readonly active: string;
  readonly locales: readonly LocaleDefinition[];
  readonly revision: number;
}

export interface LanguageRegistration {
  readonly id: string;
  readonly label: string;
  readonly fallback: string;
}

export type LocaleDict = Record<string, string>;
export type Translate = (
  key: string,
  params?: Record<string, unknown>,
) => string;

const BUILT_IN: readonly LocaleDefinition[] = Object.freeze([
  Object.freeze({ id: "en", label: "English" }),
  Object.freeze({ id: "pt", label: "Português", fallback: "en" }),
]);

export interface LocaleRuntimeOptions {
  readonly languages?: readonly string[];
  readonly document?: Document;
}

export class LocaleRuntime {
  private readonly dictionaries = new Map<string, Map<string, LocaleDict>>();
  private readonly bound = new Map<string, Translate>();
  private readonly catalog = new Map<string, LocaleDefinition>();
  private readonly fallbackChains = new Map<string, readonly string[]>();
  private readonly listeners = new Set<() => void>();
  private readonly documentRef: Document | undefined;
  private readonly browserLanguages: readonly string[];
  private revision = 0;
  private active: string;

  constructor(options: LocaleRuntimeOptions = {}) {
    this.documentRef =
      options.document ??
      (typeof document === "undefined" ? undefined : document);
    this.browserLanguages =
      options.languages ??
      (typeof navigator === "undefined"
        ? []
        : [
            ...((navigator as { languages?: readonly string[] }).languages ?? []),
            navigator.language,
          ].filter((value): value is string => typeof value === "string"));
    for (const locale of BUILT_IN) this.catalog.set(localeKey(locale.id), locale);
    this.active = this.resolveInitialLocale();
    this.syncDocumentLanguage();
  }

  getLocale(): LocaleSnapshot {
    return this.getSnapshot();
  }

  getSnapshot(): LocaleSnapshot {
    return Object.freeze({
      active: this.active,
      locales: this.localeList(),
      revision: this.revision,
    });
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  onChange(fn: (snapshot: LocaleSnapshot) => void): () => void {
    return this.subscribe(() => fn(this.getSnapshot()));
  }

  resolveText(text: string | Record<string, string>): string {
    if (typeof text === "string") return text;
    return this.fallbackChain(this.active).reduceRight(
      (resolved, locale) => text[localeKey(locale)] ?? resolved,
      text[FALLBACK_LOCALE] ?? "",
    );
  }

  setLocale(id: string): void {
    const match = this.catalog.get(localeKey(id));
    if (match === undefined) {
      throw new HarnessError(
        `locale "${id}" is not registered`,
        "LocaleNotRegisteredError",
        400,
      );
    }
    if (this.active === match.id) return;
    this.active = match.id;
    this.syncDocumentLanguage();
    this.publish();
  }

  addLanguage(input: LanguageRegistration): () => void {
    const candidate = normalizeLanguage(input);
    const key = localeKey(candidate.id);
    if (this.catalog.has(key)) {
      throw new HarnessError(
        `locale "${candidate.id}" is already registered`,
        "LocaleAlreadyRegisteredError",
        409,
      );
    }
    const fallback = this.catalog.get(localeKey(candidate.fallback));
    if (fallback === undefined) {
      throw new HarnessError(
        `locale fallback "${candidate.fallback}" is not registered`,
        "LocaleFallbackMissingError",
        400,
      );
    }
    const language = Object.freeze({ ...candidate, fallback: fallback.id });
    this.catalog.set(key, language);
    try {
      this.assertFallbackChain(language.id);
    } catch (error) {
      this.catalog.delete(key);
      throw error;
    }
    this.publish();
    return () => {
      if (this.catalog.get(key) !== language) return;
      this.catalog.delete(key);
      this.publish();
    };
  }

  register(ns: string, locale: string, dict: LocaleDict): () => void;
  register(ns: string, dicts: Record<string, LocaleDict>): () => void;
  register(
    ns: string,
    localeOrDicts: string | Record<string, LocaleDict>,
    dict?: LocaleDict,
  ): () => void {
    const pairs: Array<[string, LocaleDict]> =
      typeof localeOrDicts === "string"
        ? [[localeOrDicts, dict as LocaleDict]]
        : Object.entries(localeOrDicts);
    for (const [locale] of pairs) {
      if (!LOCALE_ID_PATTERN.test(locale)) {
        throw new HarnessError(
          `locale id "${locale}" is not a BCP 47-style tag`,
          "LocaleIdError",
          400,
        );
      }
    }
    let locales = this.dictionaries.get(ns);
    if (!locales) {
      locales = new Map();
      this.dictionaries.set(ns, locales);
    }
    for (const [locale] of pairs) {
      if (locales.has(localeKey(locale))) {
        throw new HarnessError(
          `locale namespace "${ns}" already has locale "${locale}"`,
          "LocaleDictionaryConflictError",
          409,
        );
      }
    }
    for (const [locale, entries] of pairs) {
      locales.set(localeKey(locale), { ...entries });
    }
    this.publish();
    return () => {
      const owner = this.dictionaries.get(ns);
      if (!owner) return;
      let removed = false;
      for (const [locale, entries] of pairs) {
        const key = localeKey(locale);
        const current = owner.get(key);
        if (current && sameEntries(current, entries)) {
          owner.delete(key);
          removed = true;
        }
      }
      if (removed) this.publish();
    };
  }

  has(ns: string, locale: string): boolean {
    return this.dictionaries.get(ns)?.has(localeKey(locale)) ?? false;
  }

  bind(ns: string): Translate {
    let translate = this.bound.get(ns);
    if (!translate) {
      translate = (key, params) => this.translate(ns, key, params);
      this.bound.set(ns, translate);
    }
    return translate;
  }

  private translate(
    ns: string,
    key: string,
    params?: Record<string, unknown>,
  ): string {
    const chain = this.fallbackChain(this.active);
    const template =
      this.lookup(ns, key, chain) ??
      (ns !== COMMON_NS ? this.lookup(COMMON_NS, key, chain) : undefined) ??
      key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      name in params ? String(params[name]) : match,
    );
  }

  private lookup(
    ns: string,
    key: string,
    chain: readonly string[],
  ): string | undefined {
    const locales = this.dictionaries.get(ns);
    for (const locale of chain) {
      const value = locales?.get(localeKey(locale))?.[key];
      if (value !== undefined) return value;
    }
    return undefined;
  }

  private publish(): void {
    this.revision += 1;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        log.error("locale subscriber failed", error as Error);
      }
    }
  }

  private localeList(): readonly LocaleDefinition[] {
    return Object.freeze([...this.catalog.values()]);
  }

  private resolveInitialLocale(): string {
    return detectBrowserLocale(this.localeList(), this.browserLanguages) ??
      FALLBACK_LOCALE;
  }

  private assertFallbackChain(start: string): void {
    const seen = new Set<string>();
    let current = this.catalog.get(localeKey(start));
    while (current !== undefined) {
      const key = localeKey(current.id);
      if (seen.has(key)) {
        throw new HarnessError(
          `locale fallback cycle includes "${current.id}"`,
          "LocaleFallbackCycleError",
          500,
        );
      }
      seen.add(key);
      if (key === localeKey(FALLBACK_LOCALE)) return;
      if (current.fallback === undefined) {
        throw new HarnessError(
          `locale "${current.id}" fallback chain does not reach "${FALLBACK_LOCALE}"`,
          "LocaleFallbackMissingError",
          400,
        );
      }
      const next = this.catalog.get(localeKey(current.fallback));
      if (next === undefined) {
        throw new HarnessError(
          `locale fallback "${current.fallback}" is not registered`,
          "LocaleFallbackMissingError",
          400,
        );
      }
      current = next;
    }
  }

  private fallbackChain(start: string): readonly string[] {
    const startKey = localeKey(start);
    const cached = this.fallbackChains.get(startKey);
    if (cached !== undefined) return cached;
    const chain: string[] = [];
    const seen = new Set<string>();
    let current = this.catalog.get(startKey);
    while (current !== undefined && !seen.has(localeKey(current.id))) {
      const key = localeKey(current.id);
      seen.add(key);
      chain.push(current.id);
      current =
        current.fallback === undefined
          ? undefined
          : this.catalog.get(localeKey(current.fallback));
    }
    if (!seen.has(localeKey(FALLBACK_LOCALE))) chain.push(FALLBACK_LOCALE);
    const resolved = Object.freeze(chain);
    this.fallbackChains.set(startKey, resolved);
    return resolved;
  }

  private syncDocumentLanguage(): void {
    if (!this.documentRef) return;
    const language = this.active === "zh" ? "zh-CN" : this.active;
    if (this.documentRef.documentElement.lang !== language) {
      this.documentRef.documentElement.lang = language;
    }
  }
}

function localeKey(value: string): string {
  return value.toLowerCase();
}

function normalizeLanguage(input: LanguageRegistration): LanguageRegistration {
  if (!LOCALE_ID_PATTERN.test(input.id)) {
    throw new HarnessError(
      `locale id "${input.id}" is not a BCP 47-style tag`,
      "LocaleIdError",
      400,
    );
  }
  if (input.label.trim() === "") {
    throw new HarnessError(
      "locale label must not be empty",
      "LocaleLabelError",
      400,
    );
  }
  if (!LOCALE_ID_PATTERN.test(input.fallback)) {
    throw new HarnessError(
      `locale fallback "${input.fallback}" is not a BCP 47-style tag`,
      "LocaleIdError",
      400,
    );
  }
  return Object.freeze({ id: input.id, label: input.label, fallback: input.fallback });
}

function sameEntries(left: LocaleDict, right: LocaleDict): boolean {
  const leftKeys = Object.keys(left);
  if (leftKeys.length !== Object.keys(right).length) return false;
  return leftKeys.every((key) => left[key] === right[key]);
}

export function detectBrowserLocale(
  locales: readonly LocaleDefinition[],
  languages: readonly string[],
): string | undefined {
  for (const tag of languages) {
    const requested = localeKey(tag);
    const exact = locales.find((locale) => localeKey(locale.id) === requested);
    if (exact !== undefined) return exact.id;
    const primary = requested.split("-")[0];
    const match = locales.find(
      (locale) => localeKey(locale.id).split("-")[0] === primary,
    );
    if (match !== undefined) return match.id;
  }
  return undefined;
}
