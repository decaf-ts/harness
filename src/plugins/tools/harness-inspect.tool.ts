import type { MaybeContextualArg } from "@decaf-ts/core";
import { EventBus } from "../../core/events/EventBus";
import {
  HarnessRegistry,
  HARNESS_CAPABILITIES,
  HARNESS_CAPABILITY_INJECTABLE_KEYS,
} from "../../core/registry/HarnessRegistry";
import { sessionEventTypes } from "../../shared/session/models";
import { SystemPromptService } from "../../core/prompt/SystemPromptService";
import { SkillRegistryService } from "../../core/skills/SkillRegistryService";
import {
  Tool,
  type JsonSchema,
  type ToolExecutionContext,
  type ToolOutput,
} from "../../core/tools/Tool";
import { ToolRegistry } from "../../core/tools/ToolRegistry";
import { env } from "../../core/config";
import type { PluginLoaderService } from "../PluginLoaderService";
import type { PluginStatus } from "../types";

/**
 * @description Registered name of the runtime inspection tool
 * @const HARNESS_INSPECT_TOOL_NAME
 * @category Plugins
 */
export const HARNESS_INSPECT_TOOL_NAME = "harness_inspect";

const HARNESS_INSPECT_PARAMETERS: JsonSchema = {
  type: "object",
  additionalProperties: false,
  properties: {},
};

const SENSITIVE_KEY =
  /(api[-_]?key|token|secret|password|credential|authorization|bearer|withai|(?:^|[_-])key$)/i;

const REDACTED = "***redacted***";

const SENSITIVE_VALUE_PATTERNS: Array<[RegExp, string]> = [
  [/(bearer\s+)([A-Za-z0-9._~+/=-]+)/gi, `$1${REDACTED}`],
  [
    /([a-z][a-z0-9+.-]*:\/\/)([^\s/@:]+):([^\s/@]+)@/gi,
    `$1${REDACTED}@`,
  ],
  [
    /([?&](?:token|access_token|api[-_]?key|apikey|secret|password)=)([^&\s#]+)/gi,
    `$1${REDACTED}`,
  ],
  [/((?:^|\s)_auth(?:Token)?\s*=\s*)(\S+)/gi, `$1${REDACTED}`],
  [
    /\b(?:sk|ghp|gho|ghs|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{16,}\b/g,
    REDACTED,
  ],
  [/\bAKIA[0-9A-Z]{16}\b/g, REDACTED],
  [
    /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    REDACTED,
  ],
];

function redactHarnessValue(value: string): string {
  let output = value;
  for (const [pattern, replacement] of SENSITIVE_VALUE_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

/**
 * @description Redact secret-looking values from a configuration tree
 * @summary Recursively copies arrays and plain objects, replacing the value of
 * any key matching the sensitive-name pattern with `"***redacted***"`; the
 * pattern includes the creator/with-ai key group so an inspect snapshot can
 * never surface the decryption key. String values are additionally scrubbed
 * for secret-shaped content even under an
 * innocuous key: `Bearer` tokens, credentials embedded in URLs
 * (`scheme://user:pass@host`), token/api-key/secret/password query parameters,
 * `_auth`/`_authToken` assignments, common provider key prefixes
 * (`sk-`, `ghp_`, `gho_`, `ghs_`, `github_pat_`, `xox[baprs]-`), AWS access key
 * ids (`AKIA...`), and JWT-shaped triples. Used by {@link HarnessInspectTool}
 * so effective configuration can be inspected without exposing credentials.
 * @param {unknown} value - the configuration value to copy.
 * @return {unknown} the redacted copy.
 * @function redactHarnessConfig
 * @category Plugins
 */
export function redactHarnessConfig(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => redactHarnessConfig(entry));
  }
  if (typeof value === "string") return redactHarnessValue(value);
  if (!value || typeof value !== "object") return value;
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    output[key] = SENSITIVE_KEY.test(key)
      ? REDACTED
      : redactHarnessConfig(entry);
  }
  return output;
}

/**
 * @description Dependencies read by the inspection tool
 * @summary Every field is a live harness capability; the tool never mutates
 * them. `plugins` is optional so the tool also runs in a harness build without
 * a plugin loader.
 * @interface HarnessInspectDependencies
 * @category Plugins
 */
export interface HarnessInspectDependencies {
  registry: HarnessRegistry;
  bus: EventBus;
  tools: ToolRegistry;
  skills: SkillRegistryService;
  prompts: SystemPromptService;
  plugins?: PluginLoaderService;
}

/**
 * @description Read-only runtime inspection tool
 * @summary The decaf counterpart to upstream `cordis_inspect`. It returns live
 * catalogs only — registered capabilities, event channels, session event
 * types, tools, skills, prompt sections, plugin status, and the redacted
 * effective configuration. It has no mutation path and performs no registrations.
 * @class HarnessInspectTool
 * @extends Tool
 * @category Plugins
 * @example
 * ```typescript
 * const tool = new HarnessInspectTool({ registry, bus, tools, skills, prompts });
 * const snapshot = await tool.execute({}, context);
 * ```
 */
export class HarnessInspectTool extends Tool {
  /**
   * @description Tool name, `harness_inspect`
   */
  readonly name = HARNESS_INSPECT_TOOL_NAME;

  /**
   * @description Model-facing description of the read-only inspection surface
   */
  readonly description =
    "Inspect the running harness without changing it: registered services, event channels, session event types, tools, skills, prompt sections, plugin status, and effective configuration with secrets redacted.";

  /**
   * @description JSON schema; the tool takes no arguments
   */
  readonly parameters = HARNESS_INSPECT_PARAMETERS;

  constructor(private readonly deps: HarnessInspectDependencies) {
    super();
  }

  /**
   * @description Collect the live runtime snapshot
   * @param {Record<string, any>} _args - unused; inspection takes no arguments.
   * @param {ToolExecutionContext} context - the executing session.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<ToolOutput>} the JSON snapshot and the same data in `meta`.
   */
  async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput> {
    const { registry, bus, tools, skills, prompts, plugins } = this.deps;
    const catalog = await skills.catalog(...ctxArgs);
    const pluginStatus: PluginStatus[] = plugins
      ? await plugins.status(...ctxArgs)
      : [];
    const snapshot = {
      services: HARNESS_CAPABILITIES.map((capability) => ({
        capability,
        serviceKey: HARNESS_CAPABILITY_INJECTABLE_KEYS[capability],
        available: registry.has(capability, ...ctxArgs),
      })),
      eventChannels: bus.listChannels(...ctxArgs),
      sessionEventTypes: sessionEventTypes.list(),
      tools: tools.list(...ctxArgs).map((definition) => ({
        name: definition.name,
        description: definition.description,
        requiresApproval: definition.requiresApproval === true,
        parameters: definition.parameters,
      })),
      skills: catalog,
      promptSections: prompts.listSections(...ctxArgs),
      plugins: pluginStatus,
      config: redactHarnessConfig(env),
    };
    return {
      content: JSON.stringify(snapshot, null, 2),
      meta: { ...snapshot, sessionId: context.sessionId },
    };
  }
}

/**
 * @description Register {@link HarnessInspectTool} on a tool registry
 * @param {ToolRegistry} registry - the target registry.
 * @param {HarnessInspectDependencies} deps - the live capabilities to inspect.
 * @param {...MaybeContextualArg} args - optional decaf context arguments.
 * @return {function(): void} the registration disposer.
 * @function registerHarnessInspectTool
 * @category Plugins
 */
export function registerHarnessInspectTool(
  registry: ToolRegistry,
  deps: HarnessInspectDependencies,
  ...args: MaybeContextualArg<any>
): () => void {
  return registry.register(new HarnessInspectTool(deps), ...args);
}
