/**
 * @module harness-prompt-studio/ui/testing/fake-transport
 * @description In-memory transport and fixtures of the Prompt Studio screen specs.
 */
import { vi } from "vitest";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import { templateVarNames } from "../../shared/template";
import { setOwnProperty } from "../../shared/own";
import type {
  PromptStudioCodeSandboxView,
  PromptStudioCompletionFilters,
  PromptStudioCompletionView,
  PromptStudioDashboardView,
  PromptStudioDatasetSummary,
  PromptStudioImportResult,
  PromptStudioDatasetView,
  PromptStudioEvaluatorView,
  PromptStudioItemView,
  PromptStudioModelInfo,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
  PromptStudioRatingCounts,
  PromptStudioVariablePair,
  PromptStudioVariantVersion,
} from "../../shared/contracts";
import { promptStudioTokenCount } from "../../shared/tokens";
import {
  PromptStudioRequestError,
  type PromptStudioDownloadedFile,
  type PromptStudioTransport,
} from "../transport/client";

/** One project for the fixtures. */
export function projectView(overrides: Partial<ProjectView> = {}): ProjectView {
  return {
    id: "default",
    name: "Default",
    key: "DEF",
    workspaceIds: [],
    visibility: "private",
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

/** Default messages of a new prompt: a system and a user message with one text block. */
export function promptStudioMessages() {
  return [
    { role: "system" as const, blocks: [{ id: "sys-block", kind: "text" as const, muted: false, activeId: "sys-v1", variants: [{ id: "sys-v1" }] }] },
    { role: "user" as const, blocks: [{ id: "user-block", kind: "text" as const, muted: false, activeId: "user-v1", variants: [{ id: "user-v1" }] }] },
  ];
}

/**
 * Prompt variables as the server derives them from the texts: the names used in the latest
 * texts of the text-block variants, in stored order then new ones empty; unused names drop,
 * and a name the project defines is not created (an explicit non-empty prompt value is kept).
 */
export function promptStudioVariablesFrom(
  messages: PromptStudioPromptView["messages"],
  texts: Record<string, string>,
  base: Record<string, string>,
  projectVariables: Record<string, string> = {}
): Record<string, string> {
  const used: string[] = [];
  for (const message of messages ?? []) {
    for (const block of message.blocks ?? []) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants ?? []) {
        for (const name of templateVarNames(texts[variant.id] ?? "")) {
          if (!used.includes(name)) used.push(name);
        }
      }
    }
  }
  const projectDefines = (name: string): boolean =>
    Object.prototype.hasOwnProperty.call(projectVariables ?? {}, name);
  const next: Record<string, string> = {};
  for (const name of Object.keys(base ?? {})) {
    if (!used.includes(name)) continue;
    const value = base[name] ?? "";
    if (projectDefines(name) && value === "") continue;
    setOwnProperty(next, name, value);
  }
  for (const name of used) {
    if (Object.prototype.hasOwnProperty.call(next, name)) continue;
    if (projectDefines(name)) continue;
    setOwnProperty(next, name, "");
  }
  return next;
}

/** A prompt view for the fixtures. */
export function promptStudioPrompt(
  overrides: Partial<PromptStudioPromptView> = {}
): PromptStudioPromptView {
  const now = 1_700_000_000_000;
  return {
    id: "p1",
    projectId: "default",
    name: "Prompt 1",
    revision: 1,
    params: {},
    variables: {},
    messages: promptStudioMessages(),
    texts: { "sys-v1": "You are helpful.", "user-v1": "Hello {{name}}" },
    versions: { "sys-v1": 1, "user-v1": 1 },
    evaluatorCount: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** Removes the texts of a prompt view, leaving a summary shape. */
function withoutTexts(view: PromptStudioPromptView): Omit<PromptStudioPromptView, "texts"> {
  const copy: Omit<PromptStudioPromptView, "texts"> & { texts?: Record<string, string> } = {
    ...view,
  };
  delete copy.texts;
  return copy;
}

/** A prompt summary for the fixtures. */
export function promptStudioSummary(
  overrides: Partial<PromptStudioPromptSummary> = {}
): PromptStudioPromptSummary {
  return {
    ...withoutTexts(promptStudioPrompt(overrides)),
    completionCount: overrides.completionCount ?? 0,
  };
}

/** A dataset summary for the fixtures. */
export function promptStudioDataset(
  overrides: Partial<PromptStudioDatasetSummary> = {}
): PromptStudioDatasetSummary {
  const now = 1_700_000_000_000;
  return {
    id: "d1",
    projectId: "default",
    name: "Tickets",
    prefix: "",
    suffix: "",
    itemCount: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** An item view for the fixtures. */
export function promptStudioItem(
  overrides: Partial<PromptStudioItemView> = {}
): PromptStudioItemView {
  const now = 1_700_000_000_000;
  return {
    id: "i1",
    datasetId: "d1",
    order: 0,
    text: "",
    version: 1,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** Token statistics of a list of latest item texts, as the server computes them. */
export function datasetStats(
  items: ReadonlyArray<{ text: string }>
): { averageTokenCount: number; medianTokenCount: number } {
  const tokens = items.map((item) => promptStudioTokenCount(item.text)).sort((a, b) => a - b);
  const sum = tokens.reduce((total, value) => total + value, 0);
  const averageTokenCount = tokens.length ? Math.round(sum / tokens.length) : 0;
  let medianTokenCount = 0;
  if (tokens.length) {
    const middle = Math.floor(tokens.length / 2);
    medianTokenCount =
      tokens.length % 2 === 1
        ? tokens[middle]
        : Math.round((tokens[middle - 1] + tokens[middle]) / 2);
  }
  return { averageTokenCount, medianTokenCount };
}

/** A dataset view for the fixtures. */
export function promptStudioDatasetView(
  overrides: Partial<PromptStudioDatasetView> = {}
): PromptStudioDatasetView {
  const base = promptStudioDataset({ itemCount: 0 });
  const items = overrides.items ?? [];
  const stats = datasetStats(items);
  return {
    ...base,
    ...overrides,
    items,
    itemCount: overrides.itemCount ?? items.length,
    averageTokenCount: overrides.averageTokenCount ?? stats.averageTokenCount,
    medianTokenCount: overrides.medianTokenCount ?? stats.medianTokenCount,
    prompts: overrides.prompts ?? [],
  };
}

/** A completion for the fixtures. */
export function promptStudioCompletion(
  overrides: Partial<PromptStudioCompletionView> = {}
): PromptStudioCompletionView {
  const now = 1_700_000_000_000;
  return {
    id: "c1",
    projectId: "default",
    promptId: "p1",
    status: "done",
    provider: "openai",
    model: "gpt-test",
    params: {},
    sent: [{ role: "user", text: "Hello" }],
    hash: "hash",
    fragments: [],
    variables: [],
    refs: "{}",
    output: "Hi there",
    priceKnown: true,
    evaluations: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** An evaluator view for the fixtures. */
export function promptStudioEvaluator(
  overrides: Partial<PromptStudioEvaluatorView> = {}
): PromptStudioEvaluatorView {
  const now = 1_700_000_000_000;
  const id = overrides.id ?? "ev-1";
  return {
    id,
    promptId: "p1",
    name: "Check",
    description: "What the check does",
    kind: "text",
    enabled: true,
    order: 0,
    configVersion: 1,
    versionId: `version-${id}-1`,
    executed: false,
    config: { negate: false, mode: "contains", caseSensitive: true, text: "hello" },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** A dashboard view for the fixtures: thirty quiet local days and no completion. */
export function promptStudioDashboardView(
  overrides: Partial<PromptStudioDashboardView> = {}
): PromptStudioDashboardView {
  const base = new Date(1_700_000_000_000);
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() - (29 - index)
    );
    return {
      day: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
        date.getDate()
      ).padStart(2, "0")}`,
      inputTokens: 0,
      outputTokens: 0,
      spend: [],
    };
  });
  return {
    totals: { inputTokens: 0, outputTokens: 0, spend: [], completions: 0 },
    days,
    spendSeries: [],
    models: [],
    providers: [],
    latest: null,
    unpricedCount: 0,
    ...overrides,
  };
}

/** Options of the fake transport. */
export interface FakePromptStudioOptions {
  readonly projects?: ProjectView[];
  readonly prompts?: Record<string, PromptStudioPromptSummary[]>;
  readonly datasets?: Record<string, PromptStudioDatasetSummary[]>;
  readonly datasetViews?: Record<string, PromptStudioDatasetView>;
  readonly promptViews?: Record<string, PromptStudioPromptView>;
  readonly completions?: Record<string, PromptStudioCompletionView[]>;
  readonly variantVersions?: Record<string, PromptStudioVariantVersion[]>;
  readonly projectVariables?: Record<string, Record<string, string>>;
  readonly modelInfo?: (provider: string, model: string) => PromptStudioModelInfo;
  readonly evaluators?: Record<string, PromptStudioEvaluatorView[]>;
  readonly dashboard?: PromptStudioDashboardView | ((projectId: string) => PromptStudioDashboardView);
  readonly importResult?: PromptStudioImportResult;
  readonly codeSandbox?: PromptStudioCodeSandboxView;
}

/** Fake transport: records calls and keeps a small in-memory store. */
export type FakePromptStudioTransport = {
  [K in keyof PromptStudioTransport]: ReturnType<typeof vi.fn>;
};

export function fakePromptStudioTransport(
  options: FakePromptStudioOptions = {}
): FakePromptStudioTransport {
  const projectList = [...(options.projects ?? [])];
  const lists = new Map<string, PromptStudioPromptSummary[]>(
    Object.entries(options.prompts ?? {}).map(([key, value]) => [key, [...value]])
  );
  const datasetLists = new Map<string, PromptStudioDatasetSummary[]>(
    Object.entries(options.datasets ?? {}).map(([key, value]) => [key, [...value]])
  );
  const datasetViews = new Map<string, PromptStudioDatasetView>(
    Object.entries(options.datasetViews ?? {}).map(([key, value]) => [
      key,
      {
        ...value,
        items: (value.items ?? []).map((item) => ({ ...item })),
        prompts: [...(value.prompts ?? [])],
      },
    ])
  );
  let datasetSeq = datasetViews.size;
  let itemSeq = 0;
  let batchSeq = 0;
  const datasetSummary = (view: PromptStudioDatasetView): PromptStudioDatasetSummary => ({
    id: view.id,
    projectId: view.projectId,
    name: view.name,
    prefix: view.prefix,
    suffix: view.suffix,
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
    itemCount: view.items.length,
  });
  const refreshStats = (view: PromptStudioDatasetView): PromptStudioDatasetView => {
    const stats = datasetStats(view.items);
    view.itemCount = view.items.length;
    view.averageTokenCount = stats.averageTokenCount;
    view.medianTokenCount = stats.medianTokenCount;
    return view;
  };
  const views = new Map<string, PromptStudioPromptView>(
    Object.entries(options.promptViews ?? {}).map(([key, value]) => [key, value])
  );
  const completionLists = new Map<string, PromptStudioCompletionView[]>(
    Object.entries(options.completions ?? {}).map(([key, value]) => [key, [...value]])
  );
  const evaluatorLists = new Map<string, PromptStudioEvaluatorView[]>(
    Object.entries(options.evaluators ?? {}).map(([key, value]) => [
      key,
      value.map((entry) => ({ ...entry, config: { ...(entry.config ?? {}) } })),
    ])
  );
  let evaluatorSeq = 0;
  const findEvaluator = (id: string): { list: PromptStudioEvaluatorView[]; index: number; promptId: string } | undefined => {
    for (const [promptId, list] of evaluatorLists.entries()) {
      const index = list.findIndex((entry) => entry.id === id);
      if (index >= 0) return { list, index, promptId };
    }
    return undefined;
  };
  const projectVariableRows = new Map<string, Record<string, string>>(
    Object.entries(options.projectVariables ?? {}).map(([key, value]) => [key, { ...value }])
  );
  const transport = {
    projects: vi.fn(async () => projectList),
    listPrompts: vi.fn(async (projectId: string) => lists.get(projectId) ?? []),
    createPrompt: vi.fn(async (projectId: string) => {
      const view = promptStudioPrompt({
        id: `created-${views.size + 1}`,
        projectId,
        name: `Prompt ${lists.get(projectId)?.length ?? 0 ? (lists.get(projectId)?.length ?? 0) + 1 : 1}`,
        texts: { "sys-v1": "", "user-v1": "" },
      });
      views.set(view.id, view);
      const list = lists.get(projectId) ?? [];
      list.push({ ...withoutTexts(view), completionCount: 0 });
      lists.set(projectId, list);
      return view;
    }),
    listDatasets: vi.fn(async (projectId: string) => {
      const stored = [...datasetViews.values()]
        .filter((view) => view.projectId === projectId)
        .map(datasetSummary);
      const listed = datasetLists.get(projectId) ?? [];
      return [...listed, ...stored.filter((row) => !listed.some((entry) => entry.id === row.id))];
    }),
    createDataset: vi.fn(async (projectId: string, name?: string) => {
      datasetSeq += 1;
      const now = 1_700_000_000_000 + datasetSeq;
      const view = promptStudioDatasetView({
        id: `d-new-${datasetSeq}`,
        projectId,
        name: name ?? `Dataset ${datasetSeq}`,
        createdAt: now,
        updatedAt: now,
      });
      datasetViews.set(view.id, view);
      return view;
    }),
    getDataset: vi.fn(async (id: string) => {
      const view = datasetViews.get(id);
      if (!view) throw new PromptStudioRequestError(404, "Dataset not found");
      return { ...refreshStats(view), items: view.items.map((item) => ({ ...item })) };
    }),
    patchDataset: vi.fn(
      async (
        id: string,
        body: { name?: string; prefix?: string; suffix?: string; baseUpdatedAt?: number }
      ) => {
        const view = datasetViews.get(id);
        if (!view) throw new PromptStudioRequestError(404, "Dataset not found");
        if (typeof body?.baseUpdatedAt === "number" && body.baseUpdatedAt !== view.updatedAt) {
          throw new PromptStudioRequestError(409, "The dataset changed meanwhile");
        }
        if (typeof body?.name === "string") view.name = body.name;
        if (typeof body?.prefix === "string") view.prefix = body.prefix;
        if (typeof body?.suffix === "string") view.suffix = body.suffix;
        view.updatedAt += 1;
        return { ...view, items: view.items.map((item) => ({ ...item })) };
      }
    ),
    deleteDataset: vi.fn(async (id: string) => {
      const view = datasetViews.get(id);
      if (!view) throw new PromptStudioRequestError(404, "Dataset not found");
      if (view.prompts.length) {
        throw new PromptStudioRequestError(
          409,
          `Dataset "${view.name}" is used by prompts: ${view.prompts.map((row) => `"${row.name}"`).join(", ")}`
        );
      }
      datasetViews.delete(id);
    }),
    deleteDatasetItems: vi.fn(async (id: string) => {
      const view = datasetViews.get(id);
      if (!view) throw new PromptStudioRequestError(404, "Dataset not found");
      const deleted = view.items.length;
      view.items = [];
      refreshStats(view);
      return { deleted };
    }),
    createItem: vi.fn(
      async (datasetId: string, body: { text?: string; name?: string } = {}) => {
        const view = datasetViews.get(datasetId);
        if (!view) throw new PromptStudioRequestError(404, "Dataset not found");
        itemSeq += 1;
        const order = view.items.length ? Math.min(...view.items.map((item) => item.order)) - 1 : 0;
        const item = promptStudioItem({
          id: `i-new-${itemSeq}`,
          datasetId,
          ...(body.name !== undefined ? { name: body.name } : {}),
          order,
          text: body.text ?? "",
          version: 1,
          updatedAt: view.updatedAt + itemSeq,
        });
        view.items = [item, ...view.items];
        refreshStats(view);
        return { ...item };
      }
    ),
    patchItem: vi.fn(
      async (
        id: string,
        body: { text?: string; name?: string; baseVersion?: number; baseUpdatedAt?: number }
      ) => {
        for (const view of datasetViews.values()) {
          const index = view.items.findIndex((item) => item.id === id);
          if (index < 0) continue;
          const item = view.items[index];
          const next: PromptStudioItemView & { conflict?: boolean } = {
            ...item,
            updatedAt: item.updatedAt + 1,
          };
          if (typeof body?.name === "string") next.name = body.name;
          if (typeof body?.text === "string") {
            if (body.text !== item.text) {
              const staleByVersion =
                body.baseVersion !== undefined && body.baseVersion !== item.version;
              const staleByRevision =
                body.baseUpdatedAt !== undefined && body.baseUpdatedAt !== item.updatedAt;
              const staleBase = staleByVersion || staleByRevision;
              if (staleBase) {
                next.version = item.version + 1;
                next.conflict = true;
              } else {
                next.version = item.version === 1 ? 1 : item.version;
                if (body.baseVersion === undefined) next.version = item.version + 1;
              }
            }
            next.text = body.text;
          }
          const stored = { ...next };
          delete stored.conflict;
          view.items[index] = stored;
          refreshStats(view);
          return next;
        }
        throw new PromptStudioRequestError(404, "Item not found");
      }
    ),
    deleteItem: vi.fn(async (id: string) => {
      for (const view of datasetViews.values()) {
        const index = view.items.findIndex((item) => item.id === id);
        if (index < 0) continue;
        view.items.splice(index, 1);
        refreshStats(view);
        return;
      }
      throw new PromptStudioRequestError(404, "Item not found");
    }),
    getPrompt: vi.fn(async (id: string) => {
      const view = views.get(id);
      if (!view) throw new PromptStudioRequestError(404, "Prompt not found");
      return view;
    }),
    getProjectVariables: vi.fn(async (projectId: string): Promise<PromptStudioVariablePair[]> =>
      Object.entries(projectVariableRows.get(projectId) ?? {}).map(([name, value]) => ({
        name,
        value,
      }))
    ),
    putProjectVariables: vi.fn(
      async (
        projectId: string,
        variables: PromptStudioVariablePair[]
      ): Promise<PromptStudioVariablePair[]> => {
        if (!projectList.some((project) => project.id === projectId)) {
          throw new PromptStudioRequestError(404, "Project not found");
        }
        const list = Array.isArray(variables) ? variables : [];
        projectVariableRows.set(
          projectId,
          Object.fromEntries(list.map((row) => [row.name, row.value]))
        );
        return list.map((row) => ({ ...row }));
      }
    ),
    updateProject: vi.fn(async (id: string, body: { name?: string }): Promise<ProjectView> => {
      const index = projectList.findIndex((project) => project.id === id);
      if (index < 0) throw new PromptStudioRequestError(404, "Project not found");
      const updated: ProjectView = {
        ...projectList[index],
        ...(typeof body?.name === "string" ? { name: body.name } : {}),
        updatedAt: projectList[index].updatedAt + 1,
      };
      projectList[index] = updated;
      return updated;
    }),
    patchPrompt: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      const current = views.get(id);
      if (!current) throw new PromptStudioRequestError(404, "Prompt not found");
      const next: PromptStudioPromptView = {
        ...current,
        ...(patch as Partial<PromptStudioPromptView>),
        revision: current.revision + 1,
      };
      if (
        patch["messages"] !== undefined ||
        patch["texts"] !== undefined ||
        patch["variables"] !== undefined
      ) {
        next.texts = { ...current.texts, ...((patch["texts"] as Record<string, string> | undefined) ?? {}) };
        next.messages = (patch["messages"] as PromptStudioPromptView["messages"] | undefined) ?? current.messages;
        next.variables = promptStudioVariablesFrom(
          next.messages,
          next.texts,
          (patch["variables"] as Record<string, string> | undefined) ?? current.variables ?? {},
          projectVariableRows.get(current.projectId) ?? {}
        );
      }
      views.set(id, next);
      return next;
    }),
    duplicatePrompt: vi.fn(async (id: string) => {
      const current = views.get(id);
      if (!current) throw new PromptStudioRequestError(404, "Prompt not found");
      return { ...current, id: `${id}-copy`, name: `${current.name} (copy)` };
    }),
    deletePrompt: vi.fn(async (id: string) => {
      views.delete(id);
    }),
    generate: vi.fn(async (id: string) => promptStudioCompletion({ id: "c-new", promptId: id, status: "queued" })),
    createBatch: vi.fn(async (promptId: string, blockId: string) => {
      const view = views.get(promptId);
      if (!view) throw new PromptStudioRequestError(404, "Prompt not found");
      const block = (view.messages ?? [])
        .flatMap((message) => message.blocks)
        .find((entry) => entry.id === blockId);
      if (!block) throw new PromptStudioRequestError(404, "Block not found");
      batchSeq += 1;
      const batchId = `batch-${batchSeq}`;
      const targets =
        block.kind === "data"
          ? (datasetViews.get(block.datasetId ?? "")?.items ?? []).map((item) => item.id)
          : block.variants.map((variant) => variant.id);
      const rows = targets.map((targetId, index) =>
        promptStudioCompletion({
          id: `${batchId}-c${index + 1}`,
          promptId,
          batchId,
          status: "queued",
          sent: [{ role: "user", text: targetId }],
        })
      );
      const list = completionLists.get(promptId) ?? [];
      list.unshift(...rows);
      completionLists.set(promptId, list);
      return { batchId, completions: rows.map((row) => ({ ...row })) };
    }),
    cancelBatch: vi.fn(async (batchId: string) => {
      let cancelled = 0;
      for (const [promptId, list] of completionLists.entries()) {
        const next = list.map((row) => {
          if (row.batchId !== batchId) return row;
          if (row.status !== "queued" && row.status !== "running") return row;
          cancelled += 1;
          return { ...row, status: "cancelled" as const };
        });
        completionLists.set(promptId, next);
      }
      if (!cancelled) {
        const known = [...completionLists.values()].some((list) =>
          list.some((row) => row.batchId === batchId)
        );
        if (!known) throw new PromptStudioRequestError(404, "Batch not found");
      }
      return { cancelled };
    }),
    listCompletions: vi.fn(
      async (
        promptId: string,
        page = 1,
        limit = 20,
        filters: PromptStudioCompletionFilters = {}
      ) => {
        const rows = completionLists.get(promptId) ?? [];
        const start = (Math.max(1, page) - 1) * limit;
        const totals = new Map<string, number>();
        for (const row of rows) {
          if (row.priceKnown === false || typeof row.cost !== "number" || !row.currency) continue;
          totals.set(row.currency, (totals.get(row.currency) ?? 0) + row.cost);
        }
        const costs = [...totals.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([currency, cost]) => ({ currency, cost }));
        const unpricedCount = rows.filter(
          (row) => row.status === "done" && row.priceKnown !== true
        ).length;
        const archived = filters.archived === true;
        const grades = filters.rating ?? [];
        const needle = filters.search?.toLowerCase();
        const matching = rows.filter((row) => {
          if ((row.archivedAt !== undefined) !== archived) return false;
          if (grades.length && (!row.rating || !grades.includes(row.rating))) return false;
          if (needle !== undefined && !(row.output ?? "").toLowerCase().includes(needle)) {
            return false;
          }
          if (filters.ref && !String(row.refs ?? "").split("|").includes(filters.ref)) {
            return false;
          }
          return true;
        });
        return {
          rows: matching.slice(start, start + limit),
          total: matching.length,
          allTotal: rows.length,
          costs,
          unpricedCount,
        };
      }
    ),
    getRatings: vi.fn(async (promptId: string): Promise<PromptStudioRatingCounts> => {
      const rows = completionLists.get(promptId) ?? [];
      const counts: PromptStudioRatingCounts = {};
      for (const row of rows) {
        for (const fragment of row.fragments ?? []) {
          if (!fragment.refId) continue;
          if (!Object.prototype.hasOwnProperty.call(counts, fragment.refId)) {
            counts[fragment.refId] = { great: 0, good: 0, neutral: 0, bad: 0 };
          }
          if (row.rating) counts[fragment.refId][row.rating] += 1;
        }
      }
      return counts;
    }),
    getCompletion: vi.fn(async (id: string): Promise<PromptStudioCompletionView> => {
      for (const list of completionLists.values()) {
        const row = list.find((entry) => entry.id === id);
        if (row) return { ...row };
      }
      throw new PromptStudioRequestError(404, "Completion not found");
    }),
    patchCompletion: vi.fn(
      async (
        id: string,
        body: { rating?: PromptStudioCompletionView["rating"] | null; archived?: boolean }
      ): Promise<PromptStudioCompletionView> => {
        for (const list of completionLists.values()) {
          const index = list.findIndex((entry) => entry.id === id);
          if (index < 0) continue;
          const current = list[index];
          const next: PromptStudioCompletionView = { ...current };
          if (Object.prototype.hasOwnProperty.call(body ?? {}, "rating")) {
            const rating = (body as { rating?: PromptStudioCompletionView["rating"] | null }).rating;
            if (rating === null || rating === undefined) delete next.rating;
            else next.rating = rating;
          }
          if (Object.prototype.hasOwnProperty.call(body ?? {}, "archived")) {
            if (body.archived === true) next.archivedAt = next.archivedAt ?? 1_700_000_500_000;
            else delete next.archivedAt;
          }
          next.updatedAt = current.updatedAt + 1;
          list[index] = next;
          return { ...next };
        }
        throw new PromptStudioRequestError(404, "Completion not found");
      }
    ),
    deleteCompletion: vi.fn(async (id: string): Promise<void> => {
      for (const [promptId, list] of completionLists.entries()) {
        const index = list.findIndex((entry) => entry.id === id);
        if (index < 0) continue;
        const row = list[index];
        if (row.status === "queued" || row.status === "running") {
          throw new PromptStudioRequestError(409, `Completion "${id}" is ${row.status} and cannot be deleted`);
        }
        list.splice(index, 1);
        completionLists.set(promptId, list);
        return;
      }
      throw new PromptStudioRequestError(404, "Completion not found");
    }),
    deletePromptCompletions: vi.fn(async (promptId: string) => {
      const list = completionLists.get(promptId) ?? [];
      if (list.some((row) => row.status === "queued" || row.status === "running")) {
        throw new PromptStudioRequestError(409, "The prompt has a queued or running completion");
      }
      completionLists.set(promptId, []);
      return { deleted: list.length };
    }),
    getVariantVersions: vi.fn(
      async (variantId: string): Promise<PromptStudioVariantVersion[]> =>
        (options.variantVersions?.[variantId] ?? []).map((version) => ({ ...version }))
    ),
    cancelCompletion: vi.fn(async (id: string) => promptStudioCompletion({ id, status: "cancelled" })),
    modelInfo: vi.fn(async (provider: string, model: string) =>
      options.modelInfo?.(provider, model) ?? {
        provider,
        model,
        priceKnown: false,
        contextWindow: "unknown",
        efforts: [],
        supportedParameters: ["responseFormat", "seed", "frequencyPenalty", "presencePenalty"],
      }
    ),
    listEvaluators: vi.fn(async (promptId: string) =>
      (evaluatorLists.get(promptId) ?? []).map((entry) => ({
        ...entry,
        config: { ...(entry.config ?? {}) },
      }))
    ),
    createEvaluator: vi.fn(
      async (
        promptId: string,
        body: { name: string; kind: string; description?: string; config: Record<string, unknown> }
      ) => {
        evaluatorSeq += 1;
        const list = evaluatorLists.get(promptId) ?? [];
        const id = `ev-new-${evaluatorSeq}`;
        const view = promptStudioEvaluator({
          id,
          promptId,
          name: body.name,
          description: body.description ?? "",
          kind: body.kind,
          enabled: true,
          order: list.length,
          configVersion: 1,
          versionId: `version-${id}-1`,
          executed: false,
          config: { ...(body.config ?? {}) },
        });
        list.push(view);
        evaluatorLists.set(promptId, list);
        return { ...view, config: { ...view.config } };
      }
    ),
    patchEvaluator: vi.fn(
      async (
        id: string,
        body: {
          name?: string;
          description?: string;
          enabled?: boolean;
          confirmCode?: boolean;
          config?: Record<string, unknown>;
          baseVersion?: number;
          baseUpdatedAt?: number;
        }
      ) => {
        const found = findEvaluator(id);
        if (!found) throw new PromptStudioRequestError(404, "Evaluator not found");
        const current = found.list[found.index];
        if (typeof body?.baseVersion === "number" && body.baseVersion !== current.configVersion) {
          throw new PromptStudioRequestError(409, "The evaluator changed meanwhile");
        }
        if (typeof body?.baseUpdatedAt === "number" && body.baseUpdatedAt !== current.updatedAt) {
          throw new PromptStudioRequestError(409, "The evaluator changed meanwhile");
        }
        const next: PromptStudioEvaluatorView = {
          ...current,
          ...(typeof body?.name === "string" ? { name: body.name } : {}),
          ...(typeof body?.description === "string" ? { description: body.description } : {}),
          ...(typeof body?.enabled === "boolean" ? { enabled: body.enabled } : {}),
          updatedAt: current.updatedAt + 1,
        };
        if (body?.config !== undefined) {
          const changed = JSON.stringify(body.config) !== JSON.stringify(current.config);
          if (changed) {
            const version = current.executed ? current.configVersion + 1 : current.configVersion;
            next.config = { ...body.config };
            next.configVersion = version;
            next.versionId = `version-${id}-${version}`;
            next.executed = false;
          }
        }
        found.list[found.index] = next;
        return { ...next, config: { ...(next.config ?? {}) } };
      }
    ),
    deleteEvaluator: vi.fn(async (id: string): Promise<void> => {
      const found = findEvaluator(id);
      if (!found) throw new PromptStudioRequestError(404, "Evaluator not found");
      found.list.splice(found.index, 1);
    }),
    dashboard: vi.fn(async (projectId: string): Promise<PromptStudioDashboardView> =>
      typeof options.dashboard === "function"
        ? options.dashboard(projectId)
        : options.dashboard ?? promptStudioDashboardView()
    ),
    codeSandbox: vi.fn(
      async (): Promise<PromptStudioCodeSandboxView> =>
        options.codeSandbox ?? { bwrap: true, networkIsolated: true }
    ),
    exportPrompt: vi.fn(
      async (
        id: string,
        chosen: { format: string; variables: string }
      ): Promise<PromptStudioDownloadedFile> => ({
        filename: `${id}.${chosen.format}`,
        contentType: "application/octet-stream",
        bytes: new Blob(["export"]),
      })
    ),
    exportCompletions: vi.fn(
      async (promptId: string, query: { format: string }): Promise<PromptStudioDownloadedFile> => ({
        filename: `${promptId}-completions.${query.format}`,
        contentType: "application/octet-stream",
        bytes: new Blob(["export"]),
      })
    ),
    exportProject: vi.fn(
      async (projectId: string): Promise<PromptStudioDownloadedFile> => ({
        filename: `${projectId}.json`,
        contentType: "application/json",
        bytes: new Blob(["{}"]),
      })
    ),
    importProject: vi.fn(
      async (projectId: string, file: unknown): Promise<PromptStudioImportResult> => {
        void projectId;
        void file;
        return (
          options.importResult ?? {
            prompts: 0,
            datasets: 0,
            items: 0,
            variables: 0,
            evaluators: 0,
            codeEvaluatorsOff: [],
            completions: 0,
            keptVariables: [],
          }
        );
      }
    ),
  };
  return transport as unknown as FakePromptStudioTransport;
}
