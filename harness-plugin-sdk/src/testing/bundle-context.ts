import {
  createMockPluginContext,
  type FlowStepContribution,
  type LocaleNamespaceContribution,
  type MockPluginContext,
  type PageContribution,
  type PanelContribution,
  type PluginDisposable,
  type ThemeContribution,
} from "@decaf-ts/integrations/plugins/sdk";

/**
 * @description Names of the harness `BundleContext` services the mock records.
 * @summary These are the service surfaces a harness bundle typically touches
 * during registration: tool, prompt, skill, agent, and LLM registries.
 * @typedef {"tools" | "prompts" | "skills" | "agents" | "llm"} BundleServiceName
 * @memberOf module:harness-plugin-sdk.testing
 */
export type BundleServiceName =
  | "tools"
  | "prompts"
  | "skills"
  | "agents"
  | "llm";

/**
 * @description Every source a `BundleServiceCall` can report.
 * @summary Includes the five service names plus the model/controller/server
 * helpers the harness context exposes directly.
 * @typedef {"tools" | "prompts" | "skills" | "agents" | "llm" | "models" | "controllers" | "server"} BundleCallSource
 * @memberOf module:harness-plugin-sdk.testing
 */
export type BundleCallSource =
  | BundleServiceName
  | "models"
  | "controllers"
  | "server";

/**
 * @description One recorded service call on the mock bundle context.
 * @interface BundleServiceCall
 * @memberOf module:harness-plugin-sdk.testing
 */
export interface BundleServiceCall {
  /** Service, or direct helper, that received the call. */
  service: BundleCallSource;
  /** Method name invoked on the service. */
  method: string;
  /** Arguments the method was called with. */
  args: unknown[];
}

/**
 * @description Recording proxy for one harness service.
 * @summary Any unknown method called on the proxy records a
 * {@link BundleServiceCall} and returns a benign default (a disposer for
 * register/configure-style names, an empty array for list-like names, or
 * `undefined`). Caller overrides take precedence.
 * @typedef {Object} MockBundleService
 * @memberOf module:harness-plugin-sdk.testing
 */
export type MockBundleService = {
  /** Name of the service this proxy records for. */
  readonly serviceName: BundleServiceName;
  /** Calls recorded for this service. */
  readonly calls: BundleServiceCall[];
  /** Caller-provided overrides keyed by method name. */
  [method: string]: any;
};

/**
 * @description Map of service name to its recording proxy.
 * @typedef {Record<BundleServiceName, MockBundleService>} MockBundleServices
 * @memberOf module:harness-plugin-sdk.testing
 */
export type MockBundleServices = Record<BundleServiceName, MockBundleService>;

/**
 * @description Minimal installed-plugin descriptor exposed by the mock.
 * @interface MockInstalledPlugin
 * @memberOf module:harness-plugin-sdk.testing
 */
export interface MockInstalledPlugin {
  /** Plugin id. */
  id: string;
  /** Plugin display name. */
  name: string;
  /** Plugin version. */
  version: string;
  /** Installed package directory. */
  directory: string;
}

/**
 * @description Options for {@link createMockBundleContext}.
 * @interface MockBundleContextOptions
 * @memberOf module:harness-plugin-sdk.testing
 */
export interface MockBundleContextOptions {
  /** Plugin id; defaults to the base mock context id. */
  pluginId?: string;
  /** Plugin API version; defaults to the base mock context version. */
  apiVersion?: number;
  /** Host context values exposed through `context`. */
  context?: Record<string, unknown>;
  /** Field overrides for the installed-plugin descriptor. */
  plugin?: Partial<MockInstalledPlugin>;
  /** Per-service method overrides merged over the recording proxies. */
  services?: Partial<Record<BundleServiceName, Record<string, any>>>;
}

/**
 * @description Harness `BundleContext` test double.
 * @summary Extends the generic mock plugin context with the harness service
 * surfaces, an installed-plugin descriptor, and a unified call log, so a bundle
 * can run without a live harness.
 * @interface MockHarnessBundleContext
 * @extends MockPluginContext
 * @memberOf module:harness-plugin-sdk.testing
 */
export interface MockHarnessBundleContext extends MockPluginContext {
  /** Tool-service recording proxy. */
  readonly tools: MockBundleService;
  /** Prompt-service recording proxy. */
  readonly prompts: MockBundleService;
  /** Skill-service recording proxy. */
  readonly skills: MockBundleService;
  /** Agent-service recording proxy. */
  readonly agents: MockBundleService;
  /** LLM-service recording proxy. */
  readonly llm: MockBundleService;
  /** Host context values. */
  readonly context: Record<string, unknown>;
  /** Installed-plugin descriptor. */
  readonly plugin: MockInstalledPlugin;
  /** Every recorded service call across all services. */
  readonly calls: BundleServiceCall[];
  /** Records a model registration. */
  registerModel(model: unknown): PluginDisposable;
  /** Records and stores a panel contribution. */
  registerPanel(contribution: PanelContribution): PluginDisposable;
  /** Records and stores a page contribution. */
  registerPage(contribution: PageContribution): PluginDisposable;
  /** Records and stores a flow-step contribution. */
  registerFlowStep(contribution: FlowStepContribution): PluginDisposable;
  /** Records and stores a theme contribution. */
  registerTheme(contribution: ThemeContribution): PluginDisposable;
  /** Records and stores a locale-namespace contribution. */
  registerLocaleNamespace(
    contribution: LocaleNamespaceContribution
  ): PluginDisposable;
  /** Records an LLM provider registration. */
  registerLlmProvider(contribution: unknown): PluginDisposable;
  /** Records a controller registration. */
  registerController(controller: unknown): PluginDisposable;
  /** Records the registration of a live stream. */
  registerLive(stream: unknown): PluginDisposable;
  /** Records SSE enablement. */
  enableSse(): PluginDisposable;
}

function serviceMethodResult(method: string): unknown {
  if (/^(register|configure|on|off|section|add|use)/.test(method)) {
    return () => undefined;
  }
  if (
    method === "list" ||
    method === "providers" ||
    method === "models" ||
    method === "sessionIds" ||
    method === "catalog"
  ) {
    return [];
  }
  if (method === "handlerCount") return 0;
  if (method === "settings") return {};
  return undefined;
}

function createRecordingService(
  name: BundleServiceName,
  calls: BundleServiceCall[],
  overrides: Record<string, any> = {}
): MockBundleService {
  return new Proxy(overrides, {
    get(target, property, receiver) {
      if (property === "serviceName") return name;
      if (property === "calls") return calls;
      if (property === "then") return undefined;
      if (Reflect.has(target, property)) {
        return Reflect.get(target, property, receiver);
      }
      if (typeof property !== "string") return undefined;
      return (...args: unknown[]) => {
        calls.push({ service: name, method: property, args });
        return serviceMethodResult(property);
      };
    },
  }) as MockBundleService;
}

/**
 * @description Creates a fresh harness bundle test double.
 * @summary Builds a generic mock plugin context, adds recording proxies for the
 * tool/prompt/skill/agent/LLM services, and exposes model/controller/server
 * helpers. Every call is appended to the shared `calls` array; contributions
 * registered through the context are stored in its recording registry.
 * @param {MockBundleContextOptions} [options] Identity, host context, plugin,
 * and service overrides.
 * @returns {MockHarnessBundleContext} A fresh mock bundle context.
 * @function createMockBundleContext
 * @memberOf module:harness-plugin-sdk.testing
 *
 * @example
 * ```typescript
 * import { createMockBundleContext } from "@decaf-ts/harness-plugin-sdk/testing";
 *
 * const context = createMockBundleContext({ pluginId: "creator" });
 * await creatorBundle.register(context);
 * assertBundleServiceCall(context, "skills", "registerProvider");
 * ```
 */
export function createMockBundleContext(
  options: MockBundleContextOptions = {}
): MockHarnessBundleContext {
  const calls: BundleServiceCall[] = [];
  const base = createMockPluginContext({
    ...(options.pluginId ? { pluginId: options.pluginId } : {}),
    ...(typeof options.apiVersion === "number"
      ? { apiVersion: options.apiVersion }
      : {}),
  });
  const overrides = options.services ?? {};
  const services: MockBundleServices = {
    tools: createRecordingService("tools", calls, overrides.tools),
    prompts: createRecordingService("prompts", calls, overrides.prompts),
    skills: createRecordingService("skills", calls, overrides.skills),
    agents: createRecordingService("agents", calls, overrides.agents),
    llm: createRecordingService("llm", calls, overrides.llm),
  };
  const pluginId = options.pluginId ?? base.pluginId;
  const plugin: MockInstalledPlugin = {
    id: pluginId,
    name: pluginId,
    version: "0.0.0-test",
    directory: process.cwd(),
    ...options.plugin,
  };

  const record = (
    service: BundleCallSource,
    method: string,
    args: unknown[]
  ): PluginDisposable => {
    calls.push({ service, method, args });
    return () => undefined;
  };

  const registerContribution = (
    register: () => PluginDisposable
  ): PluginDisposable => {
    const dispose = register();
    base.effect(dispose);
    return dispose;
  };

  const context = {
    ...base,
    ...services,
    context: options.context ?? {},
    plugin,
    calls,
    registerModel(model: unknown): PluginDisposable {
      return record("models", "registerModel", [model]);
    },
    registerPanel(contribution: PanelContribution): PluginDisposable {
      return registerContribution(() =>
        base.registry.registerPanel(contribution)
      );
    },
    registerPage(contribution: PageContribution): PluginDisposable {
      return registerContribution(() => base.registry.registerPage(contribution));
    },
    registerFlowStep(contribution: FlowStepContribution): PluginDisposable {
      return registerContribution(() =>
        base.registry.registerFlowStep(contribution)
      );
    },
    registerTheme(contribution: ThemeContribution): PluginDisposable {
      return registerContribution(() =>
        base.registry.registerTheme(contribution)
      );
    },
    registerLocaleNamespace(
      contribution: LocaleNamespaceContribution
    ): PluginDisposable {
      return registerContribution(() =>
        base.registry.registerLocaleNamespace(contribution)
      );
    },
    registerLlmProvider(contribution: unknown): PluginDisposable {
      return record("llm", "registerLlmProvider", [contribution]);
    },
    registerController(controller: unknown): PluginDisposable {
      return record("controllers", "registerController", [controller]);
    },
    registerLive(stream: unknown): PluginDisposable {
      return record("server", "registerLive", [stream]);
    },
    enableSse(): PluginDisposable {
      return record("server", "enableSse", []);
    },
  } as MockHarnessBundleContext;

  return context;
}
