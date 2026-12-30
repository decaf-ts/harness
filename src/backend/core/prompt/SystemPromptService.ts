import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { EventBus } from "../events/EventBus";
import { HarnessError } from "../../../shared/errors";
import { withHarnessContext } from "../context";
import type { LlmToolDefinition } from "../llm/LlmService";
import type { AgentRuleChoice } from "../../../shared/agents";

/**
 * @description Event dispatched at the end of system prompt assembly
 * @summary A `waterfall` channel: handlers receive the fully rendered
 * {@link PromptAssembly} and may rewrite sections, contexts, variables, tools,
 * or the rendered `system` string before the caller receives it. The service
 * recomputes `system` after the waterfall when a complete section is active.
 * @const SYSTEM_PROMPT_ASSEMBLE_EVENT
 * @category Prompt
 */
export const SYSTEM_PROMPT_ASSEMBLE_EVENT = "system-prompt/assemble";
/**
 * @description Event emitted whenever prompt registrations or settings change
 * @summary Fired after a section, context, tool provider, variable, tool
 * admission, or tool order is added or removed. The payload is `undefined`; the
 * service ignores dispatch failures other than logging them.
 * @const SYSTEM_PROMPT_CHANGE_EVENT
 * @category Prompt
 */
export const SYSTEM_PROMPT_CHANGE_EVENT = "system-prompt/change";
/**
 * @description Name of the built-in identity section
 * @summary Every {@link SystemPromptService} starts with this section at order
 * `-1000`, so it normally renders first unless another section uses a lower
 * order.
 * @const HARNESS_IDENTITY_SECTION
 * @category Prompt
 */
export const HARNESS_IDENTITY_SECTION = "harness:identity";
/**
 * @description Rest marker used by tool ordering
 * @summary Pass this token in {@link SystemPromptService.setToolOrder} to mark
 * where tools not named in the order should be inserted. Tools after the marker
 * render after the rest; tools before it render before the rest.
 * @const TOOL_ORDER_REST
 * @category Prompt
 */
export const TOOL_ORDER_REST = "<unlisted-tools>";

/**
 * @description Definition of an ordered system prompt section
 * @summary Sections are sorted by `order` and then by `name`; their text is
 * interpolated and joined with blank lines when the prompt is rendered. A
 * provider may return a promise, awaited before the section is rendered. At most
 * one section may set `complete`, in which case it replaces the normal section
 * list after assembly.
 * @interface PromptSection
 * @category Prompt
 */
export interface PromptSection {
  /** Unique section name used for duplicate detection and sorting. */
  name: string;
  /** Human description of what this section contributes, shown in plugin READMEs. */
  description?: string;
  /** Finite sort key; lower values render earlier. */
  order: number;
  /** Static text or a provider, synchronous or asynchronous, run with the assembly context. */
  text:
    | string
    | ((context: PromptAssemblyContext) => string | Promise<string>);
  /** When `false`, `{{variable}}` placeholders in the text are left untouched. */
  interpolate?: boolean;
  /** When `true`, this section replaces the assembled section list; only one may be active. */
  complete?: boolean;
}

/**
 * @description Definition of an ordered dynamic prompt context
 * @summary Contexts are assembled separately from sections and are available
 * to the assemble waterfall through {@link PromptAssembly.contexts}. They are
 * sorted by `order` and then by `name` and support the same interpolation and
 * provider behavior as sections.
 * @interface PromptContext
 * @category Prompt
 */
export interface PromptContext {
  /** Unique context name used for duplicate detection and sorting. */
  name: string;
  /** Human description of what this context contributes, shown in plugin READMEs. */
  description?: string;
  /** Finite sort key; lower values render earlier. */
  order: number;
  // Static text or a provider invoked synchronously with the assembly context.
  text: string | ((context: PromptAssemblyContext) => string);
  /** When `false`, `{{variable}}` placeholders in the text are left untouched. */
  interpolate?: boolean;
  /** Optional caller metadata flag; the service does not enforce required contexts. */
  required?: boolean;
}

/**
 * @description A section after its provider has been evaluated
 * @summary Contains the resolved text plus the interpolation flag that controls
 * whether {@link renderPrompt} expands `{{variable}}` references.
 * @interface AssembledSection
 * @category Prompt
 */
export interface AssembledSection {
  /** Section name copied from the registered definition. */
  name: string;
  /** Resolved section text. */
  text: string;
  /** When `false`, the text is emitted without variable interpolation. */
  interpolate?: boolean;
}

/**
 * @description A context after its provider has been evaluated
 * @summary Contains the resolved text plus the interpolation flag used by
 * {@link renderContextSnapshot}.
 * @interface AssembledContext
 * @category Prompt
 */
export interface AssembledContext {
  /** Context name copied from the registered definition. */
  name: string;
  /** Resolved context text. */
  text: string;
  /** When `false`, the text is emitted without variable interpolation. */
  interpolate?: boolean;
}

/**
 * @description Tool schemas reported by a tool schema provider
 * @summary `schemas` become candidate tools for assembly; `knownNames` lets a
 * provider declare tool names that are valid for ordering even when no schema is
 * currently supplied. When omitted, the names of the supplied schemas are used.
 * @interface ToolSchemaProviderResult
 * @category Prompt
 */
export interface ToolSchemaProviderResult {
  /** Tool definitions offered for this assembly. */
  schemas: LlmToolDefinition[];
  /** Optional names considered known for tool ordering. */
  knownNames?: string[];
  /** Hidden alias to canonical tool name map, so `toolNames` filters keep aliased tools. */
  aliases?: Record<string, string>;
}

/**
 * @description Callback that contributes tool definitions to prompt assembly
 * @summary Invoked synchronously once per assembly. It may throw; the error
 * propagates out of {@link SystemPromptService.assemble}. Describes the
 * returned `schemas` and optional `knownNames`.
 * @typedef {function(PromptAssemblyContext): ToolSchemaProviderResult} ToolSchemaProvider
 * @category Prompt
 */
export type ToolSchemaProvider = (
  context: PromptAssemblyContext
) => ToolSchemaProviderResult;

/**
 * @description Callback that resolves a `{{variable}}` value for an assembly
 * @summary Invoked synchronously once per assembly. Returning `undefined`
 * makes any section or context that references the variable throw during
 * rendering.
 * @typedef {function(PromptAssemblyContext): (string | undefined)} PromptVariableProvider
 * @category Prompt
 */
export type PromptVariableProvider = (
  context: PromptAssemblyContext
) => string | undefined;

/**
 * @description Inputs and open metadata supplied to a prompt assembly
 * @summary Passed unchanged to section, context, variable, and tool providers.
 * `toolNames` narrows the offered tool schemas; `signal` is available to
 * providers that cooperate with cancellation but is not consumed by the service
 * itself. Additional keys are allowed for callers and plugins.
 * @interface PromptAssemblyContext
 * @category Prompt
 */
export interface PromptAssemblyContext {
  /** Optional scope label available to providers. */
  scope?: string;
  /** Session identifier available to providers. */
  sessionId?: string;
  /** Agent identifier available to providers. */
  agentId?: string;
  /** When present, only tools with these names (provider aliases resolved) survive filtering. */
  toolNames?: string[];
  /** Optional abort signal available to providers. */
  signal?: AbortSignal;
  /** The rule choice of the agent of the turn; absent for a conversation with no agent. */
  rules?: AgentRuleChoice;
  /** Additional caller-defined assembly metadata. */
  [key: string]: any;
}

/**
 * @description Result of a complete system prompt assembly
 * @summary Contains the ordered sections and contexts, resolved variables, and
 * the admitted and ordered tools, plus the rendered `system` string. Returned
 * by {@link SystemPromptService.assemble} after the assemble waterfall has run.
 * @interface PromptAssembly
 * @category Prompt
 */
export interface PromptAssembly {
  /** Sections in rendered order. */
  sections: AssembledSection[];
  /** Contexts in rendered order. */
  contexts: AssembledContext[];
  /** Variable values produced by registered providers. */
  variables: Record<string, string | undefined>;
  /** Admitted tool definitions in configured order. */
  tools: LlmToolDefinition[];
  /** Sections joined with blank lines and interpolated for the system prompt. */
  system: string;
}

interface PromptPresentation {
  sections: AssembledSection[];
  contexts: AssembledContext[];
  variables: Record<string, string | undefined>;
  tools: LlmToolDefinition[];
}

const VARIABLE_NAME = /^[a-z][a-z0-9_]*$/;
const VARIABLE_REFERENCE = /\{\{([a-z][a-z0-9_]*)\}\}/g;

/**
 * @description Expand `{{variable}}` references in a prompt string
 * @summary Replaces every lowercase snake-case reference with its resolved
 * value. References are matched by `{{name}}` where `name` begins with a
 * lowercase letter and contains only lowercase letters, digits, and
 * underscores. A reference with no resolved value aborts the whole
 * interpolation.
 * @param {string} text - the text containing variable references.
 * @param {Record<string, string | undefined>} variables - resolved variable values.
 * @param {string} owner - label used in the error message (for example `section`).
 * @return {string} the text with all references replaced.
 * @throws {HarnessError} when the text references an unknown variable.
 * @function interpolatePromptText
 * @category Prompt
 */
export function interpolatePromptText(
  text: string,
  variables: Record<string, string | undefined>,
  owner: string
): string {
  return text.replace(VARIABLE_REFERENCE, (_match, name: string) => {
    const value = variables[name];
    if (value === undefined) {
      throw new HarnessError(
        `Prompt ${owner} references unknown variable "${name}"`
      );
    }
    return value;
  });
}

/**
 * @description Render each assembled prompt section with its name
 * @summary Interpolates each section unless it sets `interpolate: false`,
 * discards empty results, and preserves section order. Used for the durable
 * `system/message.sections` record so the turn panel shows the exact rendered
 * text the model received.
 * @param {Object} assembly - object with `sections` and `variables`.
 * @return {Array<{name: string, text: string}>} rendered sections with their names.
 * @throws {HarnessError} when a section references an unknown variable.
 * @function renderPromptSections
 * @category Prompt
 */
export function renderPromptSections(assembly: {
  sections: AssembledSection[];
  variables: Record<string, string | undefined>;
}): Array<{ name: string; text: string }> {
  return assembly.sections
    .map((section) => ({
      name: section.name,
      text:
        section.interpolate === false
          ? section.text
          : interpolatePromptText(section.text, assembly.variables, "section"),
    }))
    .filter((section) => section.text.length > 0);
}

/**
 * @description Render assembled sections into the system prompt string
 * @summary Interpolates each section unless it sets `interpolate: false`,
 * discards empty results, and joins the remaining text with two newlines. The
 * order of the supplied sections is preserved.
 * @param {Object} assembly - presentation object with `sections`, `contexts`, `variables`, and `tools`.
 * @return {string} the rendered system prompt.
 * @throws {HarnessError} when a section references an unknown variable.
 * @function renderPrompt
 * @category Prompt
 */
export function renderPrompt(assembly: PromptPresentation): string {
  return renderPromptSections(assembly)
    .map((section) => section.text)
    .join("\n\n");
}

/**
 * @description Render assembled contexts into a standalone snapshot string
 * @summary Interpolates each context unless it sets `interpolate: false`,
 * discards empty results, and joins the remaining text with two newlines. Used
 * to inspect the dynamic context without mixing it into the system prompt.
 * @param {Object} assembly - presentation object with `sections`, `contexts`, `variables`, and `tools`.
 * @return {string} the rendered context snapshot.
 * @throws {HarnessError} when a context references an unknown variable.
 * @function renderContextSnapshot
 * @category Prompt
 */
export function renderContextSnapshot(assembly: PromptPresentation): string {
  return assembly.contexts
    .map((context) =>
      context.interpolate === false
        ? context.text
        : interpolatePromptText(context.text, assembly.variables, "context")
    )
    .filter((text) => text.length > 0)
    .join("\n\n");
}

function compareSections(
  left: PromptSection,
  right: PromptSection
): number {
  return left.order === right.order
    ? left.name.localeCompare(right.name)
    : left.order - right.order;
}

function compareTools(
  left: LlmToolDefinition,
  right: LlmToolDefinition
): number {
  return left.name.localeCompare(right.name);
}

function orderTools(
  tools: LlmToolDefinition[],
  toolOrder: string[] | undefined,
  knownNames: Set<string>
): LlmToolDefinition[] {
  if (!toolOrder) return [...tools].sort(compareTools);
  const unknown = toolOrder.filter(
    (name) => name !== TOOL_ORDER_REST && !knownNames.has(name)
  );
  if (unknown.length > 0) {
    throw new HarnessError(
      `Tool order references unknown tool(s): ${unknown.join(", ")}`
    );
  }
  const restIndex = toolOrder.indexOf(TOOL_ORDER_REST);
  if (restIndex < 0) {
    throw new HarnessError(
      `Tool order must contain the "${TOOL_ORDER_REST}" rest marker`
    );
  }
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const ordered: LlmToolDefinition[] = [];
  for (const name of toolOrder) {
    if (name === TOOL_ORDER_REST) continue;
    const tool = byName.get(name);
    if (tool) {
      ordered.push(tool);
      byName.delete(name);
    }
  }
  const rest = [...byName.values()].sort(compareTools);
  ordered.splice(restIndex, 0, ...rest);
  return ordered;
}

/**
 * @description Ordered system prompt and tool schema assembler
 * @summary Owns reversible registrations for prompt sections, dynamic
 * contexts, tool schema providers, and interpolation variables. Every
 * registration returns an idempotent disposer that removes only its own entry;
 * registering a duplicate name or an invalid definition throws a
 * {@link HarnessError}. The service announces `system-prompt/change` on every
 * mutation and dispatches `system-prompt/assemble` as a waterfall when
 * {@link assemble} finishes.
 *
 * Tool schemas pass two filters before rendering: the optional admission set
 * from {@link setToolAdmission} and the optional `toolNames` list on the
 * assembly context. Parameters are deep-cloned per assembly so downstream
 * mutations cannot leak back into a provider.
 * @class SystemPromptService
 * @category Prompt
 * @example
 * ```typescript
 * const prompts = new SystemPromptService();
 * const dispose = prompts.section({ name: "greeting", order: 10, text: "Hello {{user_name}}" });
 * prompts.variable("user_name", () => "Ada");
 * const assembly = await prompts.assemble();
 * dispose();
 * ```
 */
@service("harness-prompts")
export class SystemPromptService extends Service {
  /**
   * @description Event bus used for assemble waterfalls and change notices
   * @type {EventBus}
   * @category Prompt
   */
  @service("harness-event-bus")
  protected bus!: EventBus;

  private readonly sections = new Map<string, PromptSection>();
  private readonly contexts = new Map<string, PromptContext>();
  private readonly toolProviders = new Set<ToolSchemaProvider>();
  private readonly variables = new Map<string, PromptVariableProvider>();
  private admittedTools?: Set<string>;
  private toolOrder?: string[];

  /**
   * @description Create a prompt service seeded with the harness identity
   * @summary Registers the built-in {@link HARNESS_IDENTITY_SECTION} section at
   * order `-1000`. No events are dispatched for this initial registration.
   * @category Prompt
   */
  constructor() {
    super();
    this.sections.set(HARNESS_IDENTITY_SECTION, {
      name: HARNESS_IDENTITY_SECTION,
      order: -1000,
      text: "You are an AI agent powered by the decaf-ts harness.",
    });
  }

  /**
   * @description Register an ordered prompt section
   * @summary Copies the definition, stores it under its name, announces
   * `system-prompt/change`, and returns an idempotent disposer. Disposal removes
   * the section only if the stored registration is still the one created by
   * this call, so a replacement registered later is not removed by an older
   * disposer.
   * @param {PromptSection} definition - the section name, order, text, and flags.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that unregisters the section.
   * @throws {HarnessError} when the name is missing, the order is not finite, or the name is already registered.
   * @category Prompt
   */
  section(
    definition: PromptSection,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.section);
    if (!definition?.name) {
      throw new HarnessError("A prompt section requires a name");
    }
    if (!Number.isFinite(definition.order)) {
      throw new HarnessError(
        `Prompt section "${definition.name}" order must be a finite number`
      );
    }
    if (this.sections.has(definition.name)) {
      throw new HarnessError(
        `Prompt section "${definition.name}" is already registered`
      );
    }
    const stored: PromptSection = { ...definition };
    this.sections.set(definition.name, stored);
    log.debug(`Registered prompt section "${definition.name}"`, {
      order: definition.order,
    });
    this.announceChange(log);

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.sections.get(definition.name) === stored) {
        this.sections.delete(definition.name);
        this.announceChange(log);
      }
    };
  }

  /**
   * @description Register an ordered dynamic prompt context
   * @summary Stores a copy of the definition, announces
   * `system-prompt/change`, and returns an idempotent disposer. Like sections,
   * the disposer removes the context only when the stored registration is still
   * the one created by this call.
   * @param {PromptContext} definition - the context name, order, text, and flags.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that unregisters the context.
   * @throws {HarnessError} when the name is missing, the order is not finite, or the name is already registered.
   * @category Prompt
   */
  addContext(
    definition: PromptContext,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.addContext);
    if (!definition?.name) {
      throw new HarnessError("A prompt context requires a name");
    }
    if (!Number.isFinite(definition.order)) {
      throw new HarnessError(
        `Prompt context "${definition.name}" order must be a finite number`
      );
    }
    if (this.contexts.has(definition.name)) {
      throw new HarnessError(
        `Prompt context "${definition.name}" is already registered`
      );
    }
    const stored: PromptContext = { ...definition };
    this.contexts.set(definition.name, stored);
    log.debug(`Registered prompt context "${definition.name}"`);
    this.announceChange(log);

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.contexts.get(definition.name) === stored) {
        this.contexts.delete(definition.name);
        this.announceChange(log);
      }
    };
  }

  /**
   * @description Register a tool schema provider
   * @summary Adds the provider to a set, announces `system-prompt/change`, and
   * returns an idempotent disposer. Providers are called in insertion order on
   * every assembly; identical function references are stored once.
   * @param {ToolSchemaProvider} provider - callback returning tool schemas and known names.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that removes the provider.
   * @throws {HarnessError} when the provider is not a function.
   * @category Prompt
   */
  tools(
    provider: ToolSchemaProvider,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.tools);
    if (typeof provider !== "function") {
      throw new HarnessError("A tool schema provider must be a function");
    }
    this.toolProviders.add(provider);
    log.debug("Registered prompt tool schema provider");
    this.announceChange(log);

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.toolProviders.delete(provider)) {
        this.announceChange(log);
      }
    };
  }

  /**
   * @description Register a `{{variable}}` provider
   * @summary Validates the variable name against the lowercase snake-case
   * pattern, stores the provider, announces `system-prompt/change`, and returns
   * an idempotent disposer. Provider results are resolved once per assembly and
   * later used by section and context interpolation.
   * @param {string} name - the variable name, matching `^[a-z][a-z0-9_]*$`.
   * @param {PromptVariableProvider} provider - callback returning the value or `undefined`.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} an idempotent disposer that unregisters the variable.
   * @throws {HarnessError} when the name is invalid, the provider is not a function, or the variable is already registered.
   * @category Prompt
   */
  variable(
    name: string,
    provider: PromptVariableProvider,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.variable);
    if (!VARIABLE_NAME.test(name)) {
      throw new HarnessError(
        `Invalid prompt variable name "${name}"; expected ${String(
          VARIABLE_NAME
        )}`
      );
    }
    if (typeof provider !== "function") {
      throw new HarnessError(
        `Prompt variable "${name}" requires a provider function`
      );
    }
    if (this.variables.has(name)) {
      throw new HarnessError(
        `Prompt variable "${name}" is already registered`
      );
    }
    this.variables.set(name, provider);
    log.debug(`Registered prompt variable "${name}"`);
    this.announceChange(log);

    let disposed = false;
    return () => {
      if (disposed) return;
      disposed = true;
      if (this.variables.delete(name)) {
        this.announceChange(log);
      }
    };
  }

  /**
   * @description Limit which tool schemas may appear in an assembly
   * @summary Replaces the admission set. `null` clears the restriction, so every
   * offered tool is eligible; an array admits only the named tools. The change
   * is announced on `system-prompt/change`.
   * @param {Array<string> | null} names - admitted tool names, or `null` to clear.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @category Prompt
   */
  setToolAdmission(
    names: string[] | null,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.setToolAdmission);
    this.admittedTools = names ? new Set(names) : undefined;
    log.debug(
      this.admittedTools
        ? `Admitted ${this.admittedTools.size} tool schema(s)`
        : "Cleared tool schema admission"
    );
    this.announceChange(log);
  }

  /**
   * @description Set the rendering order for admitted tools
   * @summary `undefined` restores alphabetical ordering. A list must contain
   * each name at most once and must include {@link TOOL_ORDER_REST}; tools named
   * before the marker render first, tools not named in the list are inserted at
   * the marker, and names after it render last. Validity of the names is checked
   * during assembly against the providers' known names.
   * @param {Array<string> | undefined} names - tool names and the rest marker, or `undefined` to clear.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {void}
   * @throws {HarnessError} when a name is repeated or the rest marker is missing.
   * @category Prompt
   */
  setToolOrder(
    names: string[] | undefined,
    ...args: MaybeContextualArg<any>
  ): void {
    const { log } = this.logCtx(withHarnessContext(args), this.setToolOrder);
    if (names) {
      const seen = new Set<string>();
      for (const name of names) {
        if (seen.has(name)) {
          throw new HarnessError(
            `Tool order lists "${name}" more than once`
          );
        }
        seen.add(name);
      }
      if (!seen.has(TOOL_ORDER_REST)) {
        throw new HarnessError(
          `Tool order must contain the "${TOOL_ORDER_REST}" rest marker`
        );
      }
    }
    this.toolOrder = names ? [...names] : undefined;
    log.debug("Updated prompt tool order", {
      tools: names?.length ?? 0,
    });
    this.announceChange(log);
  }

  /**
   * @description Snapshot the registered prompt sections
   * @summary Read-only inspection surface used by `harness_inspect`. Returns
   * the section names and sort keys in render order without evaluating any text
   * provider.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Array<Object>} the section name and order pairs.
   * @category Prompt
   */
  listSections(
    ...args: MaybeContextualArg<any>
  ): Array<{ name: string; order: number }> {
    const { log } = this.logCtx(withHarnessContext(args), this.listSections);
    const sections = [...this.sections.values()]
      .sort(compareSections)
      .map((section) => ({ name: section.name, order: section.order }));
    log.debug(`Listing ${sections.length} prompt section(s)`);
    return sections;
  }

  /**
   * @description Whether a tool name passes the current admission set
   * @summary Returns `true` when no admission set is configured, otherwise
   * whether the set contains the name. This check is also applied by
   * {@link assemble} after the caller's `toolNames` filter.
   * @param {string} name - the tool name to test.
   * @return {boolean} true when the tool is eligible for assembly.
   * @category Prompt
   */
  admitted(name: string): boolean {
    return !this.admittedTools || this.admittedTools.has(name);
  }

  /**
   * @description Assemble the current prompt, contexts, variables, and tools
   * @summary Sorts sections and contexts, evaluates every provider (awaiting a
   * section provider that returns a promise, including a complete section),
   * resolves variables, clones and filters tool schemas, applies the configured
   * tool order, renders the system prompt, then dispatches the
   * `system-prompt/assemble` waterfall and returns the transformed result. When
   * a section is marked `complete`, that evaluated section replaces the
   * waterfall's section list and the system prompt is re-rendered from it.
   * @param {PromptAssemblyContext} [context] - assembly metadata and optional `toolNames` filter.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {Promise<PromptAssembly>} the final assembly, including the rendered system prompt.
   * @throws {HarnessError} when more than one complete section is active, a provider throws, a variable reference is unresolved, or the tool order names an unknown tool or omits the rest marker.
   * @category Prompt
   */
  async assemble(
    context: PromptAssemblyContext = {},
    ...args: MaybeContextualArg<any>
  ): Promise<PromptAssembly> {
    const { log } = (await this.logCtx(args, "assemble", true)).for(
      this.assemble
    );
    const sectionDefinitions = [...this.sections.values()].sort(
      compareSections
    );
    const completeSections = sectionDefinitions.filter(
      (section) => section.complete === true
    );
    if (completeSections.length > 1) {
      throw new HarnessError(
        `Multiple complete prompt sections are active: ${completeSections
          .map((section) => section.name)
          .join(", ")}`
      );
    }
    const completeSection = completeSections[0];

    const variables: Record<string, string | undefined> = {};
    for (const [name, provider] of this.variables) {
      variables[name] = provider(context);
    }

    const sections: AssembledSection[] = await Promise.all(
      sectionDefinitions.map(async (section) => ({
        name: section.name,
        text:
          typeof section.text === "function"
            ? await section.text(context)
            : section.text,
        interpolate: section.interpolate,
      }))
    );
    const completeAssembled = completeSection
      ? sections.find((section) => section.name === completeSection.name)
      : undefined;
    const contexts: AssembledContext[] = [...this.contexts.values()]
      .sort((left, right) =>
        left.order === right.order
          ? left.name.localeCompare(right.name)
          : left.order - right.order
      )
      .map((entry) => ({
        name: entry.name,
        text:
          typeof entry.text === "function"
            ? entry.text(context)
            : entry.text,
        interpolate: entry.interpolate,
      }));

    const collected: LlmToolDefinition[] = [];
    const knownNames = new Set<string>();
    const aliases = new Map<string, string>();
    for (const provider of this.toolProviders) {
      const result = provider(context);
      const schemas = (result?.schemas ?? []).map((schema) => ({
        ...schema,
        parameters: structuredClone(schema.parameters ?? {}),
      }));
      collected.push(...schemas);
      for (const name of result?.knownNames ?? schemas.map((s) => s.name)) {
        knownNames.add(name);
      }
      for (const [alias, canonical] of Object.entries(result?.aliases ?? {})) {
        aliases.set(alias, canonical);
      }
    }
    const requested = context.toolNames
      ? new Set(
          context.toolNames.map((name) => aliases.get(name) ?? name)
        )
      : undefined;
    const admitted = collected.filter(
      (tool) =>
        (!requested || requested.has(tool.name)) && this.admitted(tool.name)
    );
    const tools = orderTools(admitted, this.toolOrder, knownNames);

    const presentation: PromptPresentation = {
      sections,
      contexts,
      variables,
      tools,
    };
    const assembly: PromptAssembly = {
      ...presentation,
      system: renderPrompt(presentation),
    };
    const transformed = await this.bus.dispatch<PromptAssembly>(
      SYSTEM_PROMPT_ASSEMBLE_EVENT,
      assembly,
      ...args
    );
    const finalSections = completeAssembled
      ? [completeAssembled]
      : transformed.sections;
    const finalAssembly: PromptAssembly = {
      ...transformed,
      sections: finalSections,
      system: renderPrompt({
        sections: finalSections,
        contexts: transformed.contexts,
        variables: transformed.variables,
        tools: transformed.tools,
      }),
    };
    log.debug("Assembled system prompt", {
      sections: finalAssembly.sections.length,
      tools: finalAssembly.tools.length,
      systemChars: finalAssembly.system.length,
    });
    return finalAssembly;
  }

  private announceChange(log: {
    error: (message: string, error: unknown) => void;
    debug: (message: string) => void;
  }): void {
    void this.bus
      .dispatch(SYSTEM_PROMPT_CHANGE_EVENT, undefined)
      .catch((error: unknown) => {
        log.error("Failed to announce system prompt change", error);
      });
  }
}
