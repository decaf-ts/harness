import type { AgentModelSelection } from "./Agent";
import { HarnessError } from "../../../shared/errors";

/**
 * @description Provider/model pair accepted as a default model selection
 * @summary A default selection can pin the provider, the model, or both. When
 * the provider is omitted the currently configured provider is used.
 * @interface AgentDefaultModelSelection
 * @category Agent
 */
export interface AgentDefaultModelSelection {
  provider?: string;
  model: string;
}

/**
 * @description Where a resolved model selection came from
 * @summary Ordered by precedence, highest first. `explicit` is a per-turn
 * override, `agent` is the selection carried by the `Agent`, `session` is the
 * recorded session selection, `per-agent-default` and `default` are the
 * configured defaults, and `provider-default` is the provider's own fallback.
 * @typedef AgentModelSource
 * @category Agent
 */
export type AgentModelSource =
  | "explicit"
  | "agent"
  | "session"
  | "per-agent-default"
  | "default"
  | "provider-default";

/**
 * @description One candidate selection in the precedence chain
 * @interface AgentModelCandidate
 * @category Agent
 */
export interface AgentModelCandidate {
  selection?:
    | string
    | AgentModelSelection
    | AgentDefaultModelSelection;
  source: AgentModelSource;
}

/**
 * @description A selection that lost precedence, with the reason it was skipped
 * @interface SkippedAgentModelCandidate
 * @category Agent
 */
export interface SkippedAgentModelCandidate {
  source: AgentModelSource;
  selection: AgentModelSelection;
  reason: string;
}

/**
 * @description Result of resolving a model selection over an ordered chain
 * @interface AgentModelResolution
 * @category Agent
 */
export interface AgentModelResolution {
  /** The winning selection, or `undefined` when no candidate is usable. */
  selection?: {
    provider?: string;
    model: string;
    source: AgentModelSource;
  };
  /** Candidates that were present but rejected by the catalog check. */
  skipped: SkippedAgentModelCandidate[];
}

/**
 * @description Structural view of a provider catalog used to validate selections
 * @summary `LlmSelector` satisfies this shape; keeping it structural avoids a
 * runtime dependency from the agent module on the LLM module.
 * @interface AgentModelCatalog
 * @category Agent
 */
export interface AgentModelCatalog {
  providers(): Array<{
    id: string;
    models?: readonly string[];
    defaultModel?: string;
  }>;
}

/**
 * @description Configuration accepted by {@link AgentDefaultModelRegistry}
 * @interface AgentDefaultModelRegistryOptions
 * @category Agent
 */
export interface AgentDefaultModelRegistryOptions {
  default?: AgentDefaultModelSelection;
  byAgent?: Record<string, AgentDefaultModelSelection>;
}

/**
 * @description Persisted shape used to round-trip default models through config
 * @interface AgentDefaultModelConfig
 * @category Agent
 */
export interface AgentDefaultModelConfig {
  provider?: string;
  model?: string;
  agents?: Record<string, { provider?: string; model: string }>;
}

/**
 * @description Normalize a model selection, dropping empty values
 * @param {string | AgentModelSelection | undefined} value - raw selection.
 * @return {AgentModelSelection | undefined} the trimmed selection, if usable.
 * @function normalizeAgentModelSelection
 * @category Agent
 */
export function normalizeAgentModelSelection(
  value?: string | AgentModelSelection | AgentDefaultModelSelection
): AgentModelSelection | undefined {
  if (!value) return undefined;
  const raw =
    typeof value === "string"
      ? { model: value }
      : { provider: value.provider, model: value.model };
  const model =
    typeof raw.model === "string" ? raw.model.trim() : "";
  if (!model) return undefined;
  const provider =
    typeof raw.provider === "string" ? raw.provider.trim() : "";
  return {
    ...(provider ? { provider } : {}),
    model,
  };
}

/**
 * @description Compare two selections for equality
 * @param {AgentModelSelection} [left] - first selection.
 * @param {AgentModelSelection} [right] - second selection.
 * @return {boolean} true when both name the same provider and model.
 * @function sameAgentModelSelection
 * @category Agent
 */
export function sameAgentModelSelection(
  left?: AgentModelSelection,
  right?: AgentModelSelection
): boolean {
  return (
    (left?.provider ?? "") === (right?.provider ?? "") &&
    (left?.model ?? "") === (right?.model ?? "")
  );
}

function catalogFor(
  catalog: AgentModelCatalog | undefined,
  provider: string
): { id: string; models?: readonly string[]; defaultModel?: string } | undefined {
  return catalog?.providers().find((entry) => entry.id === provider);
}

/**
 * @description Whether a selection names a registered provider and model
 * @summary A selection without a provider is accepted because it resolves
 * against whichever provider is active. A registered provider with a declared
 * model list must contain the requested model; a provider with no declared
 * models accepts any model.
 * @param {AgentModelSelection} selection - the selection to check.
 * @param {AgentModelCatalog} [catalog] - the provider catalog; when omitted the
 * selection is accepted.
 * @return {string | undefined} the rejection reason, or undefined when valid.
 * @function agentModelSelectionProblem
 * @category Agent
 */
export function agentModelSelectionProblem(
  selection: AgentModelSelection,
  catalog?: AgentModelCatalog
): string | undefined {
  if (!catalog || !selection.provider) return undefined;
  const provider = catalogFor(catalog, selection.provider);
  if (!provider) {
    return `unknown LLM provider "${selection.provider}"`;
  }
  if (
    Array.isArray(provider.models) &&
    provider.models.length > 0 &&
    !provider.models.includes(selection.model)
  ) {
    return `model "${selection.model}" is not offered by provider "${selection.provider}"`;
  }
  return undefined;
}

/**
 * @description Throw when a configured selection is not valid for the catalog
 * @param {AgentModelSelection} selection - the selection to validate.
 * @param {AgentModelCatalog} [catalog] - the provider catalog.
 * @param {string} [context] - a prefix describing where the selection came from.
 * @return {void}
 * @throws {HarnessError} named `ConfigurationError` when the selection is invalid.
 * @function assertValidAgentModelSelection
 * @category Agent
 */
export function assertValidAgentModelSelection(
  selection: AgentModelSelection,
  catalog?: AgentModelCatalog,
  context = "agent default model"
): void {
  const problem = agentModelSelectionProblem(selection, catalog);
  if (problem) {
    throw new HarnessError(
      `Invalid ${context}: ${problem}`,
      "ConfigurationError",
      400
    );
  }
}

/**
 * @description Resolve the first usable selection in an ordered chain
 * @summary Candidates are inspected in order. Empty selections are skipped
 * silently; selections rejected by the catalog are recorded in `skipped` and
 * resolution falls through to the next candidate.
 * @param {AgentModelCandidate[]} candidates - candidates in precedence order.
 * @param {AgentModelCatalog} [catalog] - optional provider catalog for validation.
 * @return {AgentModelResolution} the winning selection and the skipped candidates.
 * @function resolveAgentModelPrecedence
 * @category Agent
 */
export function resolveAgentModelPrecedence(
  candidates: AgentModelCandidate[],
  catalog?: AgentModelCatalog
): AgentModelResolution {
  const skipped: SkippedAgentModelCandidate[] = [];
  for (const candidate of candidates) {
    const selection = normalizeAgentModelSelection(candidate.selection);
    if (!selection) continue;
    const problem = agentModelSelectionProblem(selection, catalog);
    if (problem) {
      skipped.push({
        source: candidate.source,
        selection,
        reason: problem,
      });
      continue;
    }
    return {
      selection: {
        ...(selection.provider ? { provider: selection.provider } : {}),
        model: selection.model,
        source: candidate.source,
      },
      skipped,
    };
  }
  return { skipped };
}

/**
 * @description Named defaults for agent model selection
 * @summary Holds a global default plus optional per-agent overrides. Resolution
 * precedence is: explicit turn selection, the agent's own selection, the
 * recorded session selection, the per-agent default, the global default, then
 * the provider default. A configured selection that names an unknown provider
 * or model is skipped so a bad default falls back instead of breaking a turn;
 * boot-time configuration is validated separately with
 * {@link assertValidAgentModelSelection}.
 * @class AgentDefaultModelRegistry
 * @category Agent
 */
export class AgentDefaultModelRegistry {
  private default?: AgentModelSelection;
  private readonly byAgent = new Map<string, AgentModelSelection>();

  constructor(options: AgentDefaultModelRegistryOptions = {}) {
    this.setDefault(options.default);
    for (const [agentId, selection] of Object.entries(options.byAgent ?? {})) {
      this.setAgentDefault(agentId, selection);
    }
  }

  /**
   * @description Read the global default selection
   * @return {AgentModelSelection | undefined} a detached copy, if configured.
   * @method
   */
  get defaultSelection(): AgentModelSelection | undefined {
    return this.default ? { ...this.default } : undefined;
  }

  /**
   * @description Read a per-agent default selection
   * @param {string} agentId - the agent identity.
   * @return {AgentModelSelection | undefined} a detached copy, if configured.
   * @method
   */
  agentSelection(agentId: string): AgentModelSelection | undefined {
    const selection = this.byAgent.get(agentId);
    return selection ? { ...selection } : undefined;
  }

  /**
   * @description Replace the global default selection
   * @param {AgentModelSelection | AgentDefaultModelSelection | undefined} selection - the new default.
   * @return {void}
   * @method
   */
  setDefault(
    selection?: AgentModelSelection | AgentDefaultModelSelection
  ): void {
    this.default = normalizeAgentModelSelection(selection);
  }

  /**
   * @description Replace one agent's default selection
   * @param {string} agentId - the agent identity; an empty id clears nothing.
   * @param {AgentModelSelection | AgentDefaultModelSelection | undefined} selection - the default, or undefined to clear.
   * @return {void}
   * @method
   */
  setAgentDefault(
    agentId: string,
    selection?: AgentModelSelection | AgentDefaultModelSelection
  ): void {
    const id = typeof agentId === "string" ? agentId.trim() : "";
    if (!id) return;
    const normalized = normalizeAgentModelSelection(selection);
    if (!normalized) this.byAgent.delete(id);
    else this.byAgent.set(id, normalized);
  }

  /**
   * @description Apply a persisted configuration object
   * @param {AgentDefaultModelConfig} config - global and per-agent defaults.
   * @return {void}
   * @method
   */
  applyConfig(config?: AgentDefaultModelConfig): void {
    if (!config) return;
    this.setDefault(
      config.model
        ? { provider: config.provider, model: config.model }
        : config.provider
          ? { provider: config.provider, model: "" }
          : undefined
    );
    for (const [agentId, selection] of Object.entries(config.agents ?? {})) {
      this.setAgentDefault(agentId, selection);
    }
  }

  /**
   * @description Export the current defaults for config persistence
   * @return {AgentDefaultModelConfig} a detached configuration object.
   * @method
   */
  toConfig(): AgentDefaultModelConfig {
    const agents: AgentDefaultModelConfig["agents"] = {};
    for (const [agentId, selection] of this.byAgent) {
      agents[agentId] = {
        ...(selection.provider ? { provider: selection.provider } : {}),
        model: selection.model,
      };
    }
    return {
      ...(this.default?.provider ? { provider: this.default.provider } : {}),
      ...(this.default?.model ? { model: this.default.model } : {}),
      ...(Object.keys(agents).length ? { agents } : {}),
    };
  }

  /**
   * @description Resolve a selection using the documented precedence
   * @param {string} agentId - the agent identity used for per-agent defaults.
   * @param {Object} layers - the non-default layers of the precedence chain.
   * @param {AgentModelCatalog} [catalog] - optional provider catalog for validation.
   * @return {AgentModelResolution} the winning selection and skipped candidates.
   * @method
   */
  resolve(
    agentId: string,
    layers: {
      explicit?: string | AgentModelSelection;
      agent?: string | AgentModelSelection;
      session?: string | AgentModelSelection;
      providerDefault?: string | AgentModelSelection;
    } = {},
    catalog?: AgentModelCatalog
  ): AgentModelResolution {
    return resolveAgentModelPrecedence(
      [
        { selection: layers.explicit, source: "explicit" },
        { selection: layers.agent, source: "agent" },
        { selection: layers.session, source: "session" },
        { selection: this.agentSelection(agentId), source: "per-agent-default" },
        { selection: this.defaultSelection, source: "default" },
        { selection: layers.providerDefault, source: "provider-default" },
      ],
      catalog
    );
  }
}
