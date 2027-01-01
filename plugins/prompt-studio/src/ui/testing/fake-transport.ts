/**
 * @module harness-prompt-studio/ui/testing/fake-transport
 * @description In-memory transport and fixtures of the Prompt Studio screen specs.
 */
import { vi } from "vitest";
import type { ProjectView } from "@decaf-ts/harness-core/ui/common";
import { templateVarNames } from "../../shared/template";
import { setOwnProperty } from "../../shared/own";
import type {
  PromptStudioCompletionView,
  PromptStudioDatasetSummary,
  PromptStudioModelInfo,
  PromptStudioPromptSummary,
  PromptStudioPromptView,
  PromptStudioVariablePair,
} from "../../shared/contracts";
import { PromptStudioRequestError, type PromptStudioTransport } from "../transport/client";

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

/** Options of the fake transport. */
export interface FakePromptStudioOptions {
  readonly projects?: ProjectView[];
  readonly prompts?: Record<string, PromptStudioPromptSummary[]>;
  readonly datasets?: Record<string, PromptStudioDatasetSummary[]>;
  readonly promptViews?: Record<string, PromptStudioPromptView>;
  readonly completions?: Record<string, PromptStudioCompletionView[]>;
  readonly projectVariables?: Record<string, Record<string, string>>;
  readonly modelInfo?: (provider: string, model: string) => PromptStudioModelInfo;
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
  const views = new Map<string, PromptStudioPromptView>(
    Object.entries(options.promptViews ?? {}).map(([key, value]) => [key, value])
  );
  const completionLists = new Map<string, PromptStudioCompletionView[]>(
    Object.entries(options.completions ?? {}).map(([key, value]) => [key, [...value]])
  );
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
    listDatasets: vi.fn(async (projectId: string) => datasetLists.get(projectId) ?? []),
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
    listCompletions: vi.fn(async (promptId: string, page = 1, limit = 20) => {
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
      return { rows: rows.slice(start, start + limit), total: rows.length, costs, unpricedCount };
    }),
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
  };
  return transport as unknown as FakePromptStudioTransport;
}
