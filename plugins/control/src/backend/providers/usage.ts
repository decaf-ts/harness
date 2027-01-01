/**
 * @description Registers the `usage` control surface for cost and token summaries.
 */
import { createHandle, controlError, type ControlJsonSchema } from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";
import {
  daysAgoLocal,
  guardedHandler,
  hostService,
  objectSchema,
  todayLocal,
  wrapHostError,
} from "./helpers.js";

const COST_ARGS: ControlJsonSchema = objectSchema({
  project: { type: "string" },
  task: { type: "string" },
  agent: { type: "string" },
  session: { type: "string" },
  from: { type: "string" },
  to: { type: "string" },
  groupBy: { type: "array", items: { type: "string" } },
  limit: { type: "integer", minimum: 1, maximum: 50 },
});

async function resolveProject(raw: string | undefined): Promise<string | undefined> {
  if (!raw) return undefined;
  const projects = hostService("harness-projects");
  if (projects && typeof projects.list === "function") {
    try {
      const items = (await projects.list()) as Array<Record<string, unknown>>;
      const needle = raw.trim().toLowerCase();
      const match = items.find(
        (project) =>
          String(project.id ?? "").toLowerCase() === needle ||
          String(project.key ?? "").toLowerCase() === needle ||
          String(project.name ?? "").toLowerCase() === needle
      );
      if (match?.id) return String(match.id);
    } catch {
      // fall through to raw id
    }
  }
  return raw;
}

const handler = guardedHandler(async (args: Record<string, any>, context: Record<string, any>) => {
  const cost = hostService("harness-cost");
  if (!cost || typeof cost.groups !== "function") {
    throw controlError("CAPABILITY_UNAVAILABLE", "cost service is unavailable", {
      service: "harness-cost",
    });
  }
  const to =
    typeof args.to === "string" && args.to.trim() ? args.to.trim() : todayLocal();
  const from =
    typeof args.from === "string" && args.from.trim()
      ? args.from.trim()
      : daysAgoLocal(30);
  const project =
    typeof args.project === "string" && args.project.trim()
      ? await resolveProject(args.project.trim())
      : undefined;
  const task =
    typeof args.task === "string" && args.task.trim()
      ? args.task.trim()
      : undefined;
  const agent =
    typeof args.agent === "string" && args.agent.trim()
      ? args.agent.trim()
      : undefined;
  const session =
    typeof args.session === "string" && args.session.trim()
      ? args.session.trim()
      : typeof context.session === "string"
        ? context.session
        : undefined;
  const limit =
    typeof args.limit === "number" && args.limit > 0
      ? Math.min(Math.floor(args.limit), 50)
      : 20;
  const groupBy = Array.isArray(args.groupBy)
    ? args.groupBy.filter((entry): entry is string => typeof entry === "string")
    : undefined;
  let rows: Array<Record<string, unknown>>;
  try {
    if (session && typeof cost.saved === "function") {
      rows = (await cost.saved(from, to, session)) as Array<Record<string, unknown>>;
    } else {
      rows = (await cost.groups(from, to)) as Array<Record<string, unknown>>;
    }
  } catch (error) {
    return wrapHostError(error);
  }
  const filtered = rows.filter((row) => {
    if (project && String(row.projectId ?? "") !== project) return false;
    if (task && String(row.taskId ?? "") !== task) return false;
    if (agent && String(row.agentId ?? "") !== agent) return false;
    return true;
  });
  let total = 0;
  let calls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  const currencyCounter = new Map<string, number>();
  const groupMap = new Map<string, Record<string, unknown>>();
  const selectedGroupBy =
    groupBy && groupBy.length > 0 ? groupBy : ["projectId", "model"];
  for (const row of filtered) {
    const rowCurrency = String(row.currency ?? "USD");
    const costValue =
      typeof row.totalCost === "number"
        ? row.totalCost
        : typeof row.cost === "number"
          ? row.cost
          : 0;
    total += costValue;
    const rowCalls = typeof row.calls === "number" ? row.calls : 1;
    const rowInput =
      typeof row.inputTokens === "number" ? row.inputTokens : 0;
    const rowOutput =
      typeof row.outputTokens === "number" ? row.outputTokens : 0;
    calls += rowCalls;
    inputTokens += rowInput;
    outputTokens += rowOutput;
    currencyCounter.set(
      rowCurrency,
      (currencyCounter.get(rowCurrency) ?? 0) + costValue
    );
    const key = JSON.stringify(selectedGroupBy.map((field) => row[field] ?? null));
    const existing = groupMap.get(key);
    if (existing) {
      existing.calls = Number(existing.calls) + rowCalls;
      existing.tokens = Number(existing.tokens) + rowInput + rowOutput;
      existing.cost = Number(existing.cost) + costValue;
    } else {
      const projected: Record<string, unknown> = {};
      for (const field of selectedGroupBy) {
        if (row[field] !== undefined) projected[field] = row[field];
      }
      projected.calls = rowCalls;
      projected.tokens = rowInput + rowOutput;
      projected.cost = costValue;
      projected.currency = rowCurrency;
      groupMap.set(key, projected);
    }
  }
  const currency =
    [...currencyCounter.entries()].sort(
      (left, right) => right[1] - left[1]
    )[0]?.[0] ?? "USD";
  const groups = [...groupMap.values()]
    .sort((left, right) => Number(right.cost) - Number(left.cost))
    .slice(0, limit);
  return {
    total: Number(total.toFixed(6)),
    currency,
    range: { from, to },
    calls,
    tokens: { input: inputTokens, output: outputTokens },
    groups,
    ...(project ? { projectRef: createHandle("project", project) } : {}),
    ...(session ? { sessionRef: createHandle("session", session) } : {}),
  };
});

/**
 * @description Registers the usage control surface
 * @summary Exposes `usage.cost.summary` as an op and query, backed by
 * `harness-cost`: it resolves project aliases, filters rows by project, task,
 * agent and session, defaults the range to the last 30 days, aggregates cost,
 * calls, tokens and groups, and returns the dominant currency. Available as the
 * curated `/costs [project] [from to]` command and voice phrases about costs.
 * @param {ControlService} control - the control service receiving the surface.
 * @return {Function} a disposer that unregisters the usage surface.
 * @function registerUsageProvider
 * @category Control
 */
export function registerUsageProvider(control: ControlService): () => void {
  const argumentsSchema = COST_ARGS;
  return control.registerSurface(
    {
      id: "usage",
      title: "Usage and cost",
      version: 1,
      tags: ["control"],
      ops: {
        "usage.cost.summary": {
          kind: "query",
          risk: "read",
          tier: "read",
          version: 1,
          summary:
            "Cost and token totals grouped for a project, task, agent or session",
          args: argumentsSchema,
          command: {
            name: "costs",
            title: "Costs",
            hint: "[project] [from to]",
          },
          phrases: [
            "show me the costs for {project}",
            "how much did {project} cost",
          ],
          backing: { type: "provider", provider: "harness-cost" },
        },
      },
      queries: {
        "usage.cost.summary": {
          version: 1,
          summary:
            "Cost and token totals grouped for a project, task, agent or session",
          risk: "read",
          tier: "read",
          args: argumentsSchema,
          backing: { type: "provider", provider: "harness-cost" },
        },
      },
      events: {
        "usage.changed": {
          version: 1,
          summary: "Usage or cost aggregates changed",
          payload: "UsageDelta",
          risk: "read",
          tier: "read",
        },
      },
    },
    {
      ops: { "usage.cost.summary": handler },
      queries: { "usage.cost.summary": handler },
      events: { "usage.changed": () => undefined },
    }
  );
}
