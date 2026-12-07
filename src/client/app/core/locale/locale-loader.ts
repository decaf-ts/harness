import { Logging } from "@decaf-ts/logging";
import { FALLBACK_LOCALE, LocaleDict, LocaleRuntime } from "./locale-runtime";

const log = Logging.for("HarnessLocaleLoader");

export interface LocaleLoadOptions {
  readonly fallbackLanguage?: string;
  readonly signal?: AbortSignal;
}

export interface LocaleLoadResult {
  readonly namespace: string;
  readonly requested: string;
  readonly language: string;
  readonly fallbackUsed: boolean;
  readonly loaded: boolean;
}

export type LocaleUrlResolver = string | ((language: string) => string);

export class LocaleLoader {
  constructor(
    private readonly runtime: LocaleRuntime,
    private readonly fetchImpl: typeof fetch | undefined =
      typeof fetch === "undefined" ? undefined : fetch,
  ) {}

  async load(
    namespace: string,
    language: string,
    url: LocaleUrlResolver,
    options: LocaleLoadOptions = {},
  ): Promise<LocaleLoadResult> {
    const fallback = options.fallbackLanguage ?? FALLBACK_LOCALE;
    const target = await this.loadLanguage(namespace, language, url, options.signal);
    if (target) {
      return {
        namespace,
        requested: language,
        language,
        fallbackUsed: false,
        loaded: true,
      };
    }
    if (language !== fallback) {
      const fallbackLoaded = await this.loadLanguage(
        namespace,
        fallback,
        url,
        options.signal,
      );
      return {
        namespace,
        requested: language,
        language: fallback,
        fallbackUsed: true,
        loaded: fallbackLoaded,
      };
    }
    return {
      namespace,
      requested: language,
      language: fallback,
      fallbackUsed: true,
      loaded: false,
    };
  }

  async loadAll(
    namespace: string,
    languages: readonly string[],
    url: LocaleUrlResolver,
    options: LocaleLoadOptions = {},
  ): Promise<readonly LocaleLoadResult[]> {
    const results: LocaleLoadResult[] = [];
    for (const language of languages) {
      results.push(await this.load(namespace, language, url, options));
    }
    return results;
  }

  private async loadLanguage(
    namespace: string,
    language: string,
    url: LocaleUrlResolver,
    signal?: AbortSignal,
  ): Promise<boolean> {
    if (this.runtime.has(namespace, language)) return true;
    const resolved = typeof url === "function" ? url(language) : url.replace(/\{lang\}/g, language);
    const dictionary = await this.fetchDictionary(resolved, signal);
    if (dictionary === undefined) return false;
    try {
      this.runtime.register(namespace, language, dictionary);
      return true;
    } catch (error) {
      log.warn(`locale "${language}" for "${namespace}" is already registered`, error as Error);
      return this.runtime.has(namespace, language);
    }
  }

  private async fetchDictionary(
    url: string,
    signal?: AbortSignal,
  ): Promise<LocaleDict | undefined> {
    if (!this.fetchImpl) return undefined;
    try {
      const response = await this.fetchImpl(url, {
        signal,
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        log.warn(`locale resource "${url}" rejected with status ${response.status}`);
        return undefined;
      }
      const value: unknown = await response.json();
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        log.warn(`locale resource "${url}" is not a JSON object`);
        return undefined;
      }
      const dictionary: LocaleDict = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        if (typeof entry === "string") dictionary[key] = entry;
      }
      return dictionary;
    } catch (error) {
      if (signal?.aborted) return undefined;
      log.warn(`locale resource "${url}" failed to load`, error as Error);
      return undefined;
    }
  }
}
