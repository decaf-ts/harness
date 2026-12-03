import { Injectable, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { Logging } from "@decaf-ts/logging";
import type { LocaleNamespaceContribution } from "@decaf-ts/ui-decorators/plugin";
import { asError } from "../utils/errors";
import { ContributionRegistry } from "./contribution-registry";
import { PluginAssetResolver } from "./plugin-asset-resolver";

type TranslationTree = Record<string, unknown>;

interface LocaleDocument {
  mode: "single" | "map";
  body: TranslationTree;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * @description Merges plugin locale namespaces into the decaf i18n pipeline.
 * @summary Each `@locale` contribution declares a `namespace` and locale files.
 * The service resolves those files against the plugin package, fetches them for
 * the active and fallback languages, and merges the result under the namespace
 * through `TranslateService.setTranslation`, so plugin keys travel the same
 * ngx-translate pipeline and `DecafTranslatePipe` the host uses. Re-merges on
 * catalog changes, language changes, and plugin unload; removed namespaces stay
 * harmless but their keys are no longer re-applied.
 * @class PluginI18nService
 * @category Client
 */
@Injectable({ providedIn: "root" })
export class PluginI18nService {
  private readonly translate = inject(TranslateService);
  private readonly registry = inject(ContributionRegistry);
  private readonly assets = inject(PluginAssetResolver);
  private readonly log = Logging.for("HarnessPluginI18n");

  private readonly cache = new Map<string, Promise<TranslationTree | undefined>>();
  private readonly unsubscribers: Array<() => void> = [];
  private generation = 0;
  private started = false;
  private disposed = false;

  /** Namespaces applied by the most recent successful merge, in catalog order. */
  readonly appliedNamespaces = signal<string[]>([]);

  /** Last merge error message, or `undefined` when the merge succeeded. */
  readonly lastError = signal<string | undefined>(undefined);

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    this.unsubscribers.push(this.registry.onChange(() => void this.sync()));
    const languageSubscription = this.translate.onLangChange.subscribe(() =>
      void this.sync(),
    );
    this.unsubscribers.push(() => languageSubscription.unsubscribe());
    const fallbackSubscription = this.translate.onFallbackLangChange.subscribe(
      () => void this.sync(),
    );
    this.unsubscribers.push(() => fallbackSubscription.unsubscribe());
    void this.sync();
  }

  /**
   * @description Rebuilds and applies every plugin namespace for every active language.
   * @summary Concurrent calls are generation-guarded: a slower merge that
   * started before a newer one finishes is discarded. Missing or malformed
   * locale files are logged and skipped without rejecting.
   * @return {Promise<void>} resolves when the merge settles.
   * @method
   */
  async sync(): Promise<void> {
    if (this.disposed) return;
    const generation = ++this.generation;
    const contributions = this.registry.localeNamespaces();
    if (!contributions.length) {
      this.appliedNamespaces.set([]);
      this.lastError.set(undefined);
      return;
    }
    try {
      const payloads = new Map<string, TranslationTree>();
      for (const language of this.languages()) {
        const tree: TranslationTree = {};
        for (const contribution of contributions) {
          const data = await this.loadNamespace(contribution, language);
          if (!data) continue;
          tree[contribution.namespace] = mergeTrees(
            isTree(tree[contribution.namespace])
              ? (tree[contribution.namespace] as TranslationTree)
              : {},
            data,
          );
        }
        if (Object.keys(tree).length) payloads.set(language, tree);
      }
      if (generation !== this.generation || this.disposed) return;
      for (const [language, tree] of payloads) {
        this.translate.setTranslation(
          language,
          tree as Parameters<TranslateService["setTranslation"]>[1],
          true,
        );
      }
      this.appliedNamespaces.set(
        contributions.map((contribution) => contribution.namespace),
      );
      this.lastError.set(undefined);
    } catch (error) {
      const mapped = asError(error);
      this.lastError.set(mapped.message);
      this.log.warn(`Plugin locale merge failed: ${mapped.message}`);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.started = false;
    this.generation += 1;
    for (const unsubscribe of this.unsubscribers.splice(0)) unsubscribe();
    this.cache.clear();
    this.appliedNamespaces.set([]);
  }

  private languages(): string[] {
    const languages: string[] = [];
    const push = (value: string | null | undefined): void => {
      if (!value) return;
      if (!languages.some((entry) => sameLanguage(entry, value))) {
        languages.push(value);
      }
    };
    push(this.translate.getCurrentLang?.());
    push(this.translate.getFallbackLang?.());
    for (const language of this.translate.getLangs?.() ?? []) push(language);
    if (!languages.length) push("en");
    return languages;
  }

  private async loadNamespace(
    contribution: LocaleNamespaceContribution,
    language: string,
  ): Promise<TranslationTree | undefined> {
    const revision = this.registry.catalogRevision();
    const documents = await Promise.all(
      contribution.files.map(async (file) => {
        const selected = this.assets.resolveLocaleFile(
          file,
          language,
          contribution.pluginId,
          revision,
        );
        if (!selected) return undefined;
        const body = await this.fetchJson(selected.url);
        if (!body) return undefined;
        return this.selectDocument({ mode: selected.mode, body }, language);      }),
    );
    let merged: TranslationTree = {};
    for (const document of documents) {
      if (!document) continue;
      merged = mergeTrees(merged, document.body);
    }
    return Object.keys(merged).length ? merged : undefined;
  }

  private selectDocument(
    document: LocaleDocument,
    language: string,
  ): LocaleDocument | undefined {
    if (document.mode === "single") return document;
    const direct = document.body[language];
    if (isTree(direct)) return { mode: "single", body: direct as TranslationTree };
    for (const languageName of this.languages()) {
      const value = document.body[languageName];
      if (isTree(value)) return { mode: "single", body: value as TranslationTree };
    }
    const fallback = this.translate.getFallbackLang?.();
    if (fallback) {
      const value = document.body[fallback];
      if (isTree(value)) return { mode: "single", body: value as TranslationTree };
    }
    return document;
  }

  private async fetchJson(url: string): Promise<TranslationTree | undefined> {
    const cached = this.cache.get(url);
    if (cached) return cached;
    const fetchImpl = (globalThis as unknown as { fetch?: typeof fetch }).fetch;
    if (!fetchImpl) {
      this.log.warn(`Plugin locale fetch unavailable for ${url}`);
      return undefined;
    }
    const request = fetchImpl(url, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`locale file status ${response.status}`);
        }
        const json: unknown = await response.json();
        if (!isTree(json)) {
          throw new Error("locale file is not a JSON object");
        }
        return json;
      })
      .catch((error: unknown) => {
        this.cache.delete(url);
        this.log.warn(
          `Failed to load plugin locale "${url}": ${asError(error).message}`,
        );
        return undefined;
      });
    this.cache.set(url, request);
    return request;
  }
}

function isTree(value: unknown): value is TranslationTree {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function mergeTrees(target: TranslationTree, source: TranslationTree): TranslationTree {
  const result: TranslationTree = { ...target };
  for (const key of Object.keys(source)) {
    if (UNSAFE_KEYS.has(key)) continue;
    const incoming = source[key];
    const current = result[key];
    result[key] = isTree(incoming)
      ? mergeTrees(isTree(current) ? current : {}, incoming)
      : incoming;
  }
  return result;
}

function sameLanguage(left: string, right: string): boolean {
  const normalize = (value: string) =>
    value.toLowerCase().replace(/_/g, "-").split("-")[0];
  return normalize(left) === normalize(right);
}
