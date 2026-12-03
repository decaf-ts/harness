import "reflect-metadata";
import type {
  FlowStepContribution,
  LocaleNamespaceContribution,
  PageContribution,
  PanelContribution,
  PluginContribution,
  PluginContributionKind,
  PluginContributionOfKind,
  ThemeContribution,
} from "@decaf-ts/ui-decorators/plugin";
import type {
  LlmProviderContribution,
  LlmProviderDescriptor,
} from "../../core/llm/decorators.js";
import type { EventBus } from "../../core/events/EventBus.js";

export const PLUGIN_CATALOG_CHANNEL = "plugin.catalog";

export interface ContributionCatalog {
  catalogRevision: number;
  panels: PanelContribution[];
  pages: PageContribution[];
  flow: FlowStepContribution[];
  theme: ThemeContribution[];
  locales: LocaleNamespaceContribution[];
  llmProviders: LlmProviderDescriptor[];
}

export interface ContributionCatalogChangeIds {
  added: string[];
  updated: string[];
  removed: string[];
}

export interface ContributionCatalogChange {
  id: string;
  rev: number;
  ids: ContributionCatalogChangeIds;
  ts: number;
}

export interface ContributionRegistrationOptions {
  pluginId?: string;
}

interface ContributionEntry {
  contribution: PluginContribution;
  pluginId?: string;
}

const CATALOG_KEYS: Record<PluginContributionKind, keyof ContributionCatalog> = {
  panel: "panels",
  page: "pages",
  flow: "flow",
  theme: "theme",
  locale: "locales",
};

function contributionKey(contribution: PluginContribution): string {
  return `${contribution.kind}:${contribution.id}`;
}

function ordered(contributions: PluginContribution[]): PluginContribution[] {
  return [...contributions].sort((left, right) => {
    const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
    const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return left.id.localeCompare(right.id);
  });
}

function publicLlmProvider(
  contribution: LlmProviderContribution
): LlmProviderDescriptor {
  const { service, ...descriptor } = contribution;
  void service;
  return {
    ...descriptor,
    models: [...descriptor.models],
  };
}

export class ContributionRegistry {
  private readonly entries = new Map<string, ContributionEntry>();
  private readonly llmProviderEntries = new Map<string, LlmProviderContribution>();
  private revision = 0;
  private lastChange?: ContributionCatalogChange;

  constructor(private readonly bus?: EventBus) {}

  get catalogRevision(): number {
    return this.revision;
  }

  get lastCatalogChange(): ContributionCatalogChange | undefined {
    return this.lastChange;
  }

  register(
    contribution: PluginContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerPanel(
    contribution: PanelContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerPage(
    contribution: PageContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerFlowStep(
    contribution: FlowStepContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerTheme(
    contribution: ThemeContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerLocaleNamespace(
    contribution: LocaleNamespaceContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    return this.store(contribution, options.pluginId);
  }

  registerLlmProvider(
    contribution: LlmProviderContribution,
    options: ContributionRegistrationOptions = {}
  ): () => void {
    if (!contribution || typeof contribution !== "object") {
      throw new Error("An LLM provider contribution object is required");
    }
    const id = typeof contribution.id === "string" ? contribution.id.trim() : "";
    if (!id) {
      throw new Error("An LLM provider contribution requires a non-empty id");
    }
    if (!Array.isArray(contribution.models) || !contribution.models.length) {
      throw new Error(
        `LLM provider contribution "${id}" requires at least one model`
      );
    }
    const normalized: LlmProviderContribution = {
      ...contribution,
      id,
      models: [...new Set(contribution.models)],
      ...(contribution.pluginId
        ? {}
        : options.pluginId
        ? { pluginId: options.pluginId }
        : {}),
    };
    const existing = this.llmProviderEntries.get(id);
    if (
      existing &&
      existing.pluginId === normalized.pluginId &&
      JSON.stringify(publicLlmProvider(existing)) ===
        JSON.stringify(publicLlmProvider(normalized))
    ) {
      return () => undefined;
    }
    const key = `llm-provider:${id}`;
    this.llmProviderEntries.set(id, normalized);
    if (existing) {
      this.publish([], [key], []);
    } else {
      this.publish([key], [], []);
    }
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.llmProviderEntries.get(id) !== normalized) return;
      if (existing) this.llmProviderEntries.set(id, existing);
      else this.llmProviderEntries.delete(id);
      this.publish([], [], [key]);
    };
  }

  llmProviders(pluginId?: string): LlmProviderDescriptor[] {
    return [...this.llmProviderEntries.values()]
      .filter((entry) => !pluginId || entry.pluginId === pluginId)
      .sort((left, right) => {
        const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
        const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return left.id.localeCompare(right.id);
      })
      .map(publicLlmProvider);
  }

  contributions(pluginId?: string): PluginContribution[] {
    const list = [...this.entries.values()]
      .filter((entry) => !pluginId || entry.pluginId === pluginId)
      .map((entry) => entry.contribution);
    return ordered(list);
  }

  contributionsOfKind<K extends PluginContributionKind>(
    kind: K
  ): PluginContributionOfKind<K>[] {
    return this.contributions().filter(
      (entry): entry is PluginContributionOfKind<K> => entry.kind === kind
    );
  }

  catalog(): ContributionCatalog {
    const list = this.contributions();
    return {
      catalogRevision: this.revision,
      panels: list.filter(
        (entry): entry is PanelContribution => entry.kind === "panel"
      ),
      pages: list.filter(
        (entry): entry is PageContribution => entry.kind === "page"
      ),
      flow: list.filter(
        (entry): entry is FlowStepContribution => entry.kind === "flow"
      ),
      theme: list.filter(
        (entry): entry is ThemeContribution => entry.kind === "theme"
      ),
      locales: list.filter(
        (entry): entry is LocaleNamespaceContribution => entry.kind === "locale"
      ),
      llmProviders: this.llmProviders(),
    };
  }

  catalogOfKind<K extends PluginContributionKind>(
    catalog: ContributionCatalog,
    kind: K
  ): PluginContributionOfKind<K>[] {
    return catalog[CATALOG_KEYS[kind]] as PluginContributionOfKind<K>[];
  }

  clear(): void {
    const removed = [...this.entries.keys()];
    const removedProviders = [...this.llmProviderEntries.keys()].map(
      (id) => `llm-provider:${id}`
    );
    if (!removed.length && !removedProviders.length) return;
    this.entries.clear();
    this.llmProviderEntries.clear();
    this.publish([...removed, ...removedProviders], [], []);
  }

  dispose(): void {
    this.clear();
    this.lastChange = undefined;
  }

  private store(
    contribution: PluginContribution,
    pluginId?: string
  ): () => void {
    if (!contribution || typeof contribution !== "object") {
      throw new Error("A plugin contribution object is required");
    }
    if (typeof contribution.id !== "string" || !contribution.id.length) {
      throw new Error("A plugin contribution requires a non-empty id");
    }
    if (!(contribution.kind in CATALOG_KEYS)) {
      throw new Error(
        `Unknown plugin contribution kind "${String(contribution.kind)}"`
      );
    }
    const normalized: PluginContribution = {
      ...contribution,
      ...(contribution.pluginId ? {} : pluginId ? { pluginId } : {}),
    };
    const key = contributionKey(normalized);
    const existing = this.entries.get(key);
    if (
      existing &&
      existing.pluginId === normalized.pluginId &&
      JSON.stringify(existing.contribution) === JSON.stringify(normalized)
    ) {
      return () => undefined;
    }
    const entry: ContributionEntry = {
      contribution: normalized,
      pluginId: normalized.pluginId,
    };
    this.entries.set(key, entry);
    if (existing) {
      this.publish([], [key], []);
    } else {
      this.publish([key], [], []);
    }
    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.entries.get(key) !== entry) return;
      this.entries.delete(key);
      this.publish([], [], [key]);
    };
  }

  private publish(added: string[], updated: string[], removed: string[]): void {
    this.revision += 1;
    const change: ContributionCatalogChange = {
      id: `catalog:${this.revision}`,
      rev: this.revision,
      ids: { added, updated, removed },
      ts: Date.now(),
    };
    this.lastChange = change;
    if (!this.bus) return;
    void this.bus
      .dispatch<ContributionCatalogChange>(PLUGIN_CATALOG_CHANNEL, change)
      .catch(() => undefined);
  }
}
