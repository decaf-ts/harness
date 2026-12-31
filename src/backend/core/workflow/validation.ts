import { findCycle, topologicalOrder } from "../task/graph";
import { normalizeTiming } from "../schedule/recurrence";
import type { ScheduleTiming } from "../schedule/types";
import { readForm } from "./answerForm";
import {
  limitProblems,
  parseLimitNumber,
  WORKFLOW_LIMIT_RANGES,
} from "./limits";
import {
  BLOCK_KINDS,
  type BlockKind,
  type BlockMix,
  type BlockMixBadge,
  emptyMixCounts,
  isBlockKind,
  type WorkflowBlock,
  type WorkflowDocument,
  type WorkflowValidationIssue,
  type WorkflowValidationResult,
  type WorkflowEdge,
} from "./types";

/**
 * @description Compute the block composition of a workflow document.
 * @summary Counts each block by kind, rolls kinds up into the
 * deterministic/llm/control groups, and selects a {@link BlockMixBadge}.
 * @param {WorkflowDocument} document - the workflow document to summarise.
 * @returns {BlockMix} the derived composition and badge.
 * @function deriveBlockMix
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function deriveBlockMix(document: WorkflowDocument): BlockMix {
  const counts = emptyMixCounts();
  const nodes = Array.isArray(document?.nodes) ? document.nodes : [];
  for (const node of nodes) {
    if (node && isBlockKind(node.kind)) counts[node.kind] += 1;
  }
  const llm = counts.llm + counts.agent;
  const control = counts.trigger + counts.human + counts.parallel + counts.merge;
  const deterministic =
    counts.command + counts.branch + counts.notify + control;
  const total = nodes.length;
  let badge: BlockMixBadge = "deterministic";
  if (llm > 0 && deterministic > 0) badge = "mixed";
  else if (llm > 0) badge = "llm";
  return { badge, deterministic, llm, control, total, counts };
}

function issue(
  code: string,
  message: string,
  extra: Pick<WorkflowValidationIssue, "nodeId" | "edgeId"> = {}
): WorkflowValidationIssue {
  return { code, message, ...extra };
}

const RESERVED_BLOCK_IDS = new Set<string>([
  ...Object.getOwnPropertyNames(Object.prototype),
  "prototype",
]);

function nodeSignature(node: WorkflowBlock): string {
  return `${node.id}:${node.kind}`;
}

const TRIGGER_TEXT_MAX = 200;

function triggerText(
  value: unknown,
  field: string,
  required: boolean
): string | undefined {
  if (value === undefined || value === null) {
    return required ? `${field} is required` : undefined;
  }
  if (typeof value !== "string") return `${field} must be a text`;
  if (required && !value.trim().length) return `${field} is required`;
  if (value.length > TRIGGER_TEXT_MAX) {
    return `${field} must be at most ${TRIGGER_TEXT_MAX} characters`;
  }
  return undefined;
}

interface TriggerProblem {
  code: "trigger.fields" | "trigger.timing";
  message: string;
}

function triggerFieldsProblem(message: string): TriggerProblem {
  return { code: "trigger.fields", message };
}

function triggerProblemOf(trigger: unknown): TriggerProblem | undefined {
  if (!trigger || typeof trigger !== "object" || Array.isArray(trigger)) {
    return triggerFieldsProblem("the trigger must be an object");
  }
  const raw = trigger as Record<string, unknown>;
  const kind = raw.kind;
  if (kind === "manual") return undefined;
  if (kind === "schedule") {
    const timing = raw.timing;
    if (!timing || typeof timing !== "object" || Array.isArray(timing)) {
      return triggerFieldsProblem("timing is required");
    }
    try {
      normalizeTiming(timing as ScheduleTiming, Date.now());
    } catch (error: unknown) {
      return {
        code: "trigger.timing",
        message: error instanceof Error ? error.message : String(error),
      };
    }
    return undefined;
  }
  if (kind === "task") {
    if (!["created", "moved", "approved"].includes(String(raw.event))) {
      return triggerFieldsProblem("event must be created, moved or approved");
    }
    for (const field of ["columnId", "source", "label"]) {
      const problem = triggerText(raw[field], field, false);
      if (problem) return triggerFieldsProblem(problem);
    }
    return undefined;
  }
  if (kind === "ticket") {
    const source = triggerText(raw.source, "source", true);
    if (source) return triggerFieldsProblem(source);
    if (!["new", "moved"].includes(String(raw.event))) {
      return triggerFieldsProblem("event must be new or moved");
    }
    const status = triggerText(raw.status, "status", false);
    return status ? triggerFieldsProblem(status) : undefined;
  }
  if (kind === "github") {
    const event = triggerText(raw.event, "event", true);
    if (event) return triggerFieldsProblem(event);
    for (const field of ["action", "repository", "branch"]) {
      const problem = triggerText(raw[field], field, false);
      if (problem) return triggerFieldsProblem(problem);
    }
    return undefined;
  }
  return triggerFieldsProblem(`unknown trigger kind "${String(kind)}"`);
}

function validateTriggerFields(
  nodes: Iterable<WorkflowBlock>
): WorkflowValidationIssue[] {
  const issues: WorkflowValidationIssue[] = [];
  for (const node of nodes) {
    const trigger = (node as WorkflowBlock & { trigger?: unknown }).trigger;
    if (trigger === undefined) continue;
    if (node.kind !== "trigger") {
      issues.push(
        issue(
          "trigger.place",
          `Block "${node.id}" has a trigger but is not the trigger block`,
          { nodeId: node.id }
        )
      );
      continue;
    }
    const problem = triggerProblemOf(trigger);
    if (problem) {
      issues.push(
        issue(
          problem.code,
          `Block "${node.id}" has an invalid trigger: ${problem.message}`,
          { nodeId: node.id }
        )
      );
    }
  }
  return issues;
}

/**
 * @description Command blocks reachable from the entry without passing a human gate.
 * @summary A command with no human block on at least one path from the first
 * block runs with nobody asked to approve it. One warning for each such command
 * block, in the order of the document.
 * @param {WorkflowBlock[]} nodes - the document blocks.
 * @param {Map<string, WorkflowBlock>} byId - the valid blocks by id.
 * @param {string | undefined} entry - the first block.
 * @param {WorkflowEdge[]} edges - the document edges.
 * @returns {WorkflowValidationIssue[]} the `command.gate` warnings.
 * @function commandGateWarnings
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
function commandGateWarnings(
  nodes: WorkflowBlock[],
  byId: Map<string, WorkflowBlock>,
  entry: string | undefined,
  edges: WorkflowEdge[]
): WorkflowValidationIssue[] {
  if (!entry || !byId.has(entry)) return [];
  const next = new Map<string, string[]>();
  for (const edge of edges) {
    if (!edge || !byId.has(edge.from) || !byId.has(edge.to)) continue;
    const list = next.get(edge.from) ?? [];
    list.push(edge.to);
    next.set(edge.from, list);
  }
  const seen = new Set<string>([entry]);
  const queue = [entry];
  while (queue.length) {
    const current = queue.shift()!;
    for (const target of next.get(current) ?? []) {
      if (seen.has(target)) continue;
      if (byId.get(target)?.kind === "human") continue;
      seen.add(target);
      queue.push(target);
    }
  }
  const warnings: WorkflowValidationIssue[] = [];
  for (const node of nodes) {
    if (!node || !byId.has(node.id) || byId.get(node.id) !== node) continue;
    if (node.kind !== "command" || !seen.has(node.id)) continue;
    if (typeof node.command !== "string" || !node.command.trim().length) continue;
    const label = node.label?.trim() || node.id;
    warnings.push(
      issue(
        "command.gate",
        `"${label}" runs with nobody to approve it`,
        { nodeId: node.id }
      )
    );
  }
  return warnings;
}

/**
 * @description Validate a workflow document and compute its execution order.
 * @summary Checks required structure (one trigger, valid ids/kinds, edge
 * targets, branch/merge arity, reachability, LLM prompts) and detects cycles.
 * Block ids that collide with `Object.prototype` members or `prototype` are
 * rejected as reserved (`node.id.reserved`) so a document cannot target the
 * prototype chain. `valid` is `true` only when no issues are found; `order` is
 * the topological order used by the executor. `warnings` are things worth a
 * look (`command.gate` for a command reachable with no human gate before it)
 * and never change `valid`.
 * @param {WorkflowDocument} document - the workflow document to validate.
 * @returns {WorkflowValidationResult} validity, issues, warnings, order, mix, and entry.
 * @function validateWorkflowDocument
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function validateWorkflowDocument(
  document: WorkflowDocument
): WorkflowValidationResult {
  const issues: WorkflowValidationIssue[] = [];
  const mix = deriveBlockMix(document);
  const order: string[] = [];

  if (!document || typeof document !== "object") {
    return {
      valid: false,
      issues: [issue("document", "A workflow document is required")],
      warnings: [],
      order,
      mix,
      badge: mix.badge,
    };
  }

  const nodes = Array.isArray(document.nodes) ? document.nodes : [];
  const edges = Array.isArray(document.edges) ? document.edges : [];

  if (!nodes.length) {
    issues.push(issue("nodes.empty", "A workflow needs at least one block"));
  }

  const byId = new Map<string, WorkflowBlock>();
  for (const node of nodes) {
    if (!node || typeof node.id !== "string" || !node.id.trim().length) {
      issues.push(issue("node.id", "Every block requires a non-empty id"));
      continue;
    }
    if (RESERVED_BLOCK_IDS.has(node.id)) {
      issues.push(
        issue(
          "node.id.reserved",
          `Block id "${node.id}" is reserved and cannot be used`,
          { nodeId: node.id }
        )
      );
      continue;
    }
    if (byId.has(node.id)) {
      issues.push(
        issue("node.duplicate", `Duplicate block id "${node.id}"`, {
          nodeId: node.id,
        })
      );
      continue;
    }
    if (!isBlockKind(node.kind)) {
      issues.push(
        issue(
          "node.kind",
          `Block "${node.id}" has an unknown kind "${String(node.kind)}"`,
          { nodeId: node.id }
        )
      );
      continue;
    }
    byId.set(node.id, node);
  }

  const triggers = nodes.filter((node) => node?.kind === "trigger");
  if (triggers.length === 0) {
    issues.push(
      issue("trigger.missing", "A workflow requires exactly one trigger block")
    );
  } else if (triggers.length > 1) {
    issues.push(
      issue(
        "trigger.multiple",
        "A workflow may only declare one trigger block"
      )
    );
  }

  const entry =
    document.entry && byId.has(document.entry)
      ? document.entry
      : triggers.length === 1
        ? triggers[0].id
        : undefined;

  if (document.entry && !byId.has(document.entry)) {
    issues.push(
      issue("entry.unknown", `Entry block "${document.entry}" does not exist`, {
        nodeId: document.entry,
      })
    );
  }

  if (entry && byId.get(entry)?.kind !== "trigger") {
    issues.push(
      issue("entry.kind", "The entry block must be the trigger block", {
        nodeId: entry,
      })
    );
  }

  const edgeKeys = new Set<string>();
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  const failedEdges = new Map<string, number>();
  for (const node of byId.keys()) {
    incoming.set(node, 0);
    outgoing.set(node, 0);
  }
  for (const edge of edges) {
    if (!edge || typeof edge.from !== "string" || typeof edge.to !== "string") {
      issues.push(issue("edge.shape", "Every edge needs a from and to block"));
      continue;
    }
    if (!byId.has(edge.from)) {
      issues.push(
        issue("edge.from", `Edge source "${edge.from}" does not exist`, {
          edgeId: edge.id,
        })
      );
    }
    if (!byId.has(edge.to)) {
      issues.push(
        issue("edge.to", `Edge target "${edge.to}" does not exist`, {
          edgeId: edge.id,
        })
      );
    }
    const key = `${edge.from}->${edge.to}:${edge.branch ?? ""}`;
    if (edgeKeys.has(key)) {
      issues.push(
        issue(
          "edge.duplicate",
          `Duplicate edge ${edge.from} -> ${edge.to}`,
          { edgeId: edge.id }
        )
      );
    }
    edgeKeys.add(key);
    incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
    if (edge.branch === "failed") {
      failedEdges.set(edge.from, (failedEdges.get(edge.from) ?? 0) + 1);
      const source = byId.get(edge.from);
      if (
        source &&
        source.kind !== "llm" &&
        source.kind !== "agent" &&
        source.kind !== "command"
      ) {
        issues.push(
          issue(
            "edge.failed",
            `Block "${edge.from}" cannot have an edge failed: only llm, agent and command blocks may`,
            { edgeId: edge.id, nodeId: edge.from }
          )
        );
      }
      if ((failedEdges.get(edge.from) ?? 0) > 1) {
        issues.push(
          issue(
            "edge.failed",
            `Block "${edge.from}" may have only one edge failed`,
            { edgeId: edge.id, nodeId: edge.from }
          )
        );
      }
    } else {
      outgoing.set(edge.from, (outgoing.get(edge.from) ?? 0) + 1);
    }
  }

  for (const node of byId.values()) {
    const kind = node.kind as BlockKind;
    if (kind === "merge" && (incoming.get(node.id) ?? 0) < 2) {
      issues.push(
        issue(
          "merge.incoming",
          `Merge block "${node.id}" needs at least two incoming edges`,
          { nodeId: node.id }
        )
      );
    }
    if (kind !== "trigger" && (incoming.get(node.id) ?? 0) === 0) {
      issues.push(
        issue(
          "node.unreachable",
          `Block "${node.id}" has no incoming edge and is never reached`,
          { nodeId: node.id }
        )
      );
    }
    if (kind !== "trigger" && kind !== "notify" && (outgoing.get(node.id) ?? 0) === 0) {
      issues.push(
        issue(
          "node.terminal",
          `Block "${node.id}" (${kind}) has no outgoing edge`,
          { nodeId: node.id }
        )
      );
    }
    if ((kind === "llm" || kind === "agent") && !node.prompt && !node.response) {
      issues.push(
        issue(
          "llm.prompt",
          `Block "${node.id}" needs a prompt or a canned response`,
          { nodeId: node.id }
        )
      );
    }
    if (kind === "agent" && !node.agentId) {
      issues.push(
        issue(
          "agent.profile",
          `Agent block "${node.id}" needs an agent profile id`,
          { nodeId: node.id }
        )
      );
    }
    if (kind === "llm" || kind === "agent") {
      const schema = node.config?.["schema"];
      const written =
        schema !== undefined &&
        schema !== null &&
        !(typeof schema === "string" && !schema.trim().length);
      if (written) {
        try {
          readForm(schema as string);
        } catch (error: unknown) {
          const reason =
            error instanceof Error ? error.message : String(error);
          issues.push(
            issue(
              "answer.form",
              `Block "${node.id}" has an invalid answer form: ${reason}`,
              { nodeId: node.id }
            )
          );
        }
      }
    }
    if (node.config?.makesCards === true) {
      if (kind !== "agent") {
        issues.push(
          issue(
            "cards.place",
            `Block "${node.id}" may make cards only when it is an agent block`,
            { nodeId: node.id }
          )
        );
      } else if (node.model) {
        issues.push(
          issue(
            "cards.model",
            "A block with a model of its own has no tools: take the model away to make cards",
            { nodeId: node.id }
          )
        );
      }
    }
    if (kind === "branch") {
      const labelled = edges.filter((edge) => edge.from === node.id && edge.branch);
      if (labelled.length < 2) {
        issues.push(
          issue(
            "branch.edges",
            `Branch block "${node.id}" needs true and false outgoing edges`,
            { nodeId: node.id }
          )
        );
      }
    }
    if (kind === "parallel") {
      const rawAtOnce = (node.config ?? {})["atOnce"];
      const atOncePresent =
        rawAtOnce !== undefined &&
        rawAtOnce !== null &&
        !(typeof rawAtOnce === "string" && !rawAtOnce.trim().length);
      if (atOncePresent) {
        const parsed = parseLimitNumber(rawAtOnce);
        const range = WORKFLOW_LIMIT_RANGES.atOnce;
        if (
          parsed === undefined ||
          !Number.isInteger(parsed) ||
          parsed < range.min ||
          parsed > range.max
        ) {
          issues.push(
            issue(
              "parallel.atOnce",
              `Parallel block "${node.id}" runs 1 to ${range.max} blocks at the same time`,
              { nodeId: node.id }
            )
          );
        }
      }
      const exits = edges.filter((edge) => edge.from === node.id).length;
      if (exits < 2) {
        issues.push(
          issue(
            "parallel.paths",
            `Parallel block "${node.id}" needs at least two outgoing edges`,
            { nodeId: node.id }
          )
        );
      }
    }
  }

  for (const node of byId.values()) {
    for (const problem of limitProblems(node)) {
      issues.push(
        issue(
          `limits.${problem.field}`,
          `Block "${node.id}": ${problem.message}`,
          { nodeId: node.id }
        )
      );
    }
  }

  const capUsd = document.capUsd;
  if (capUsd !== undefined && capUsd !== null) {
    const parsed = parseLimitNumber(capUsd);
    const range = WORKFLOW_LIMIT_RANGES.documentCapUsd;
    if (parsed === undefined || parsed < range.min || parsed > range.max) {
      issues.push(
        issue(
          "limits.capUsd",
          `The run cap must be a number between ${range.min} and ${range.max}`
        )
      );
    }
  }

  const triggerProblems = validateTriggerFields(byId.values());
  issues.push(...triggerProblems);

  const graphNodes = [...byId.keys()];
  const graphEdges = edges
    .filter((edge) => byId.has(edge.from) && byId.has(edge.to))
    .map((edge) => ({ from: edge.from, to: edge.to }));
  const cycle = findCycle(graphNodes, graphEdges);
  if (cycle.hasCycle) {
    issues.push(
      issue("graph.cycle", `Workflow contains a cycle: ${cycle.cycle.join(" -> ")}`)
    );
  }
  order.push(...topologicalOrder(graphNodes, graphEdges));
  const warnings = commandGateWarnings(nodes, byId, entry, edges);

  return {
    valid: issues.length === 0,
    issues,
    warnings,
    order,
    mix,
    badge: mix.badge,
    ...(entry ? { entry } : {}),
  };
}

/**
 * @description Expose the canonical list of block kinds.
 * @returns {BlockKind[]} {@link BLOCK_KINDS} as a readonly list.
 * @function blockKindList
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function blockKindList(): readonly BlockKind[] {
  return BLOCK_KINDS;
}

/**
 * @description Compute a stable content signature for a block.
 * @summary Currently the `${id}:${kind}` pair, used to detect block-level
 * changes between revisions.
 * @param {WorkflowBlock} node - the block to sign.
 * @returns {string} the block signature.
 * @function contentSignature
 * @category Workflow
 * @memberOf module:harness/core/workflow
 */
export function contentSignature(node: WorkflowBlock): string {
  return nodeSignature(node);
}
