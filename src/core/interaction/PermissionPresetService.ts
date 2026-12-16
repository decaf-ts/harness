import "reflect-metadata";
import { rehydrateAdapterDates } from "../persistence/dateHydration";
import {
  Adapter,
  ModelService,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { EventBus } from "../events/EventBus";
import {
  PERMISSION_PRESET_CHANNEL,
  PERMISSION_PRESET_EVENT,
} from "../events/interaction-events";
import { asHarnessError } from "../../shared/errors";
import type { SessionLogService } from "../session/SessionLogService";
import { SandboxPolicyService } from "../tools/SandboxPolicy";
import { PermissionPresetError } from "./errors";
import { PermissionSelection } from "./models";
import {
  CUSTOM_PRESET,
  type PermissionCatalog,
  type PermissionCatalogOption,
  type PermissionPresetSpec,
  type PermissionSelectionSnapshot,
  type PresetDecision,
  type PresetGateTarget,
  type ToolAccess,
} from "./types";

export type PermissionPresetAdapterKind = "fs" | "ram";

export interface PermissionPresetServiceConfig {
  adapter?: PermissionPresetAdapterKind;
  root?: string;
  alias?: string;
  watch?: boolean;
  presets?: Record<string, PermissionPresetSpec>;
  defaultPreset?: string;
}

export const DEFAULT_PERMISSION_PRESETS: Record<string, PermissionPresetSpec> = {
  "read-only": {
    name: "Read only",
    sandbox: "read-only",
    approval: "ask",
    description:
      "Inspect files and run read-only tools; mutating tools are denied.",
  },
  "workspace-write": {
    name: "Workspace write",
    sandbox: "workspace-write",
    approval: "ask",
    description:
      "Write inside the workspace; wider actions require approval.",
  },
  "danger-full-access": {
    name: "Full access",
    sandbox: "danger-full-access",
    approval: "never",
    description: "Full file access without approval prompts.",
  },
};

export const DEFAULT_PERMISSION_PRESET_CONFIG: Required<
  Omit<PermissionPresetServiceConfig, "presets" | "defaultPreset">
> & {
  presets: Record<string, PermissionPresetSpec>;
  defaultPreset: string;
} = {
  adapter: "fs",
  root: "./harness/.harness/data",
  alias: "harness-permissions",
  watch: false,
  presets: DEFAULT_PERMISSION_PRESETS,
  defaultPreset: "workspace-write",
};

const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "fs_read",
  "fs_list",
  "fs_meta",
  "glob",
  "grep",
  "web_fetch",
  "web_search",
  "todo_read",
  "skill",
  "harness_inspect",
  "ask_user",
  "ask_user_question",
  "job_list",
  "job_output",
  "team_task_list",
  "team_tasks",
  "subagent_list",
  "lsp_definition",
  "lsp_references",
  "lsp_hover",
  "permission_preset",
]);

export function classifyTool(target: PresetGateTarget): ToolAccess {
  if (typeof target?.name !== "string" || target.name.length === 0) {
    throw new PermissionPresetError(
      "A preset gate target requires a non-empty tool name"
    );
  }
  return READ_ONLY_TOOLS.has(target.name) ? "read" : "write";
}

class AdapterBoundSelectionService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

@service("harness-permissions")
export class PermissionPresetService extends Service {
  @service("harness-event-bus")
  protected bus!: EventBus;

  @service("harness-sessions")
  protected sessions!: SessionLogService;

  private config: PermissionPresetServiceConfig = {};
  private adapter?: Adapter<any, any, any, any>;
  private ownsAdapter = false;
  private persistence?: ModelService<PermissionSelection>;
  private initializing?: Promise<void>;

  constructor() {
    super();
  }

  async initialize(
    config: PermissionPresetServiceConfig = {},
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "initialize", true)).for(
      this.initialize
    );
    this.config = { ...this.config, ...config };
    this.validateCatalog();
    this.releasePersistence();
    log.info("Initializing harness permission preset service", {
      adapter: this.config.adapter ?? DEFAULT_PERMISSION_PRESET_CONFIG.adapter,
      alias: this.config.alias ?? DEFAULT_PERMISSION_PRESET_CONFIG.alias,
      defaultPreset: this.defaultPreset,
    });
    await this.ensureReady();
  }

  get adapterAlias(): string | undefined {
    return this.adapter?.alias;
  }

  get presets(): Record<string, PermissionPresetSpec> {
    return {
      ...(this.config.presets ?? DEFAULT_PERMISSION_PRESET_CONFIG.presets),
    };
  }

  get names(): readonly string[] {
    return Object.keys(this.presets);
  }

  get defaultPreset(): string {
    return (
      this.config.defaultPreset ??
      DEFAULT_PERMISSION_PRESET_CONFIG.defaultPreset
    );
  }

  catalog(): PermissionCatalog {
    const presets = this.presets;
    const options = Object.keys(presets).map((name) => this.optionOf(name));
    return {
      options,
      defaultOptions: options.map((option) => ({ ...option })),
      defaultPreset: this.defaultPreset,
    };
  }

  resolve(name: string): PermissionPresetSpec {
    const spec = this.presets[name];
    if (!spec) {
      throw new PermissionPresetError(
        `Unknown permission preset "${String(name)}" (known: ${this.names.join(", ") || "none"})`
      );
    }
    return { ...spec };
  }

  optionOf(name: string): PermissionCatalogOption {
    if (name === CUSTOM_PRESET) {
      return {
        value: CUSTOM_PRESET,
        name: "Custom",
        description:
          "The current sandbox and approval settings do not match a preset.",
      };
    }
    const spec = this.resolve(name);
    return {
      value: name,
      name: spec.name ?? name,
      ...(spec.description !== undefined
        ? { description: spec.description }
        : {}),
    };
  }

  async selection(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PermissionSelectionSnapshot> {
    if (!isNonEmptyString(sessionId)) {
      throw new PermissionPresetError(
        "A permission selection requires a non-empty session id"
      );
    }
    await this.ensureReady();
    try {
      const row = await this.repo().read(sessionId, ...args);
      if (row && this.presets[row.preset]) {
        return {
          sessionId: row.sessionId,
          preset: row.preset,
          updatedAt: row.updatedAt,
        };
      }
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw asHarnessError(
          error,
          `Permission selection for session "${sessionId}" could not be read`,
          "PermissionSelectionReadError"
        );
      }
    }
    return { sessionId, preset: this.defaultPreset, updatedAt: 0 };
  }

  async current(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<string> {
    const selection = await this.selection(sessionId, ...args);
    return selection.preset;
  }

  async select(
    sessionId: string,
    preset: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PermissionSelectionSnapshot> {
    const { log } = (await this.logCtx(args, "select", true)).for(this.select);
    if (!isNonEmptyString(sessionId)) {
      throw new PermissionPresetError(
        "A permission selection requires a non-empty session id"
      );
    }
    const spec = this.resolve(preset);
    await this.ensureReady();
    const now = Date.now();
    let row: PermissionSelection | undefined;
    try {
      row = await this.repo().read(sessionId, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) {
        throw asHarnessError(
          error,
          `Permission selection for session "${sessionId}" could not be read`,
          "PermissionSelectionReadError"
        );
      }
    }
    if (row) {
      row.preset = preset;
      row.updatedAt = now;
      row = await this.repo().update(row, ...args);
    } else {
      row = await this.repo().create(
        new PermissionSelection({ sessionId, preset, updatedAt: now }),
        ...args
      );
    }
    this.applySandbox(sessionId, spec);
    await this.sessions.append(
      sessionId,
      PERMISSION_PRESET_EVENT,
      { preset, sandbox: spec.sandbox, approval: spec.approval },
      ...args
    );
    const snapshot: PermissionSelectionSnapshot = {
      sessionId: row.sessionId,
      preset: row.preset,
      updatedAt: row.updatedAt,
    };
    void this.bus
      .dispatch(
        PERMISSION_PRESET_CHANNEL,
        {
          sessionId,
          preset,
          sandbox: spec.sandbox,
          approval: spec.approval,
          updatedAt: snapshot.updatedAt,
        },
        ...args
      )
      .catch(() => undefined);
    log.info(`Selected permission preset "${preset}" for session "${sessionId}"`);
    return snapshot;
  }

  gate(preset: string, target: PresetGateTarget): PresetDecision {
    const spec = this.resolve(preset);
    const access = classifyTool(target);
    if (spec.sandbox === "danger-full-access") {
      return {
        kind: "allow",
        preset,
        access,
        reason: `preset "${preset}" grants full access`,
      };
    }
    if (access === "read") {
      return {
        kind: "allow",
        preset,
        access,
        reason: `preset "${preset}" allows read-only tools`,
      };
    }
    if (spec.sandbox === "read-only") {
      return {
        kind: "deny",
        preset,
        access,
        reason: `preset "${preset}" denies mutating tools`,
        code: "PRESET_READ_ONLY",
      };
    }
    if (spec.approval === "never") {
      return {
        kind: "allow",
        preset,
        access,
        reason: `preset "${preset}" allows mutating tools without approval`,
      };
    }
    return {
      kind: "ask",
      preset,
      access,
      reason: `preset "${preset}" requires approval for mutating tools`,
      code: "PRESET_APPROVAL_REQUIRED",
    };
  }

  async gateCurrent(
    sessionId: string,
    target: PresetGateTarget,
    ...args: MaybeContextualArg<any>
  ): Promise<PresetDecision> {
    return this.gate(await this.current(sessionId, ...args), target);
  }

  async dispose(): Promise<void> {
    this.releasePersistence();
  }

  private applySandbox(
    sessionId: string,
    spec: PermissionPresetSpec
  ): void {
    try {
      const sandbox = Service.get<SandboxPolicyService>(
        "harness-sandbox-policy"
      );
      if (sandbox.isConfigured()) {
        sandbox.setMode(sessionId, spec.sandbox);
      }
    } catch (error: unknown) {
      void error;
    }
  }

  private validateCatalog(): void {
    const presets = this.config.presets ?? DEFAULT_PERMISSION_PRESET_CONFIG.presets;
    if (CUSTOM_PRESET in presets) {
      throw new PermissionPresetError(
        `"${CUSTOM_PRESET}" is reserved and cannot name a preset entry`
      );
    }
    if (Object.keys(presets).length === 0) {
      throw new PermissionPresetError(
        "A permission preset catalog requires at least one entry"
      );
    }
    const selected =
      this.config.defaultPreset ?? DEFAULT_PERMISSION_PRESET_CONFIG.defaultPreset;
    if (!presets[selected]) {
      throw new PermissionPresetError(
        `Unknown default permission preset "${selected}"`
      );
    }
  }

  private repo(): ModelService<PermissionSelection> {
    if (!this.persistence) {
      throw new PermissionPresetError(
        "Harness permission preset service is not initialized"
      );
    }
    return this.persistence;
  }

  private async ensureReady(): Promise<void> {
    if (this.persistence) return;
    if (!this.initializing) {
      this.initializing = this.buildPersistence().catch((error: unknown) => {
        this.initializing = undefined;
        throw error;
      });
    }
    await this.initializing;
  }

  private async buildPersistence(): Promise<void> {
    const config = {
      ...DEFAULT_PERMISSION_PRESET_CONFIG,
      ...this.config,
    };
    if (config.adapter !== "fs" && config.adapter !== "ram") {
      throw new PermissionPresetError(
        `Unsupported permission adapter "${config.adapter}"; expected "fs" or "ram"`
      );
    }
    let adapter: Adapter<any, any, any, any> | undefined;
    try {
      adapter = Adapter.get(config.alias) as
        | Adapter<any, any, any, any>
        | undefined;
    } catch {
      adapter = undefined;
    }
    if (adapter && adapter.flavour !== config.adapter) {
      throw new PermissionPresetError(
        `Adapter alias "${config.alias}" is already bound to flavour "${adapter.flavour}", not "${config.adapter}"`
      );
    }
    if (!adapter) {
      adapter = await this.createAdapter(config);
      this.ownsAdapter = true;
    }
    await adapter.initialize();
    if (adapter.flavour === "fs") rehydrateAdapterDates(adapter);
    this.adapter = adapter;
    const repository = Repository.forModel<
      PermissionSelection,
      Repo<PermissionSelection>
    >(PermissionSelection, adapter.alias);
    this.persistence = new AdapterBoundSelectionService(
      PermissionSelection,
      repository
    );
  }

  private async createAdapter(
    config: typeof DEFAULT_PERMISSION_PRESET_CONFIG
  ): Promise<Adapter<any, any, any, any>> {
    if (config.adapter === "ram") {
      const { RamAdapter } = await import("@decaf-ts/core/ram");
      const adapter = new RamAdapter({ user: "harness" }, config.alias);
      await adapter.initialize();
      return adapter;
    }
    const { FilesystemAdapter } = await import("@decaf-ts/core/fs");
    const adapter = rehydrateAdapterDates(
      new FilesystemAdapter(
        {
          user: "harness",
          rootDir: config.root,
          watch: config.watch,
        },
        config.alias
      )
    );
    await adapter.initialize();
    return adapter;
  }

  private releasePersistence(): void {
    if (this.adapter && this.ownsAdapter) {
      Adapter.unregister(this.adapter.alias);
    }
    this.adapter = undefined;
    this.ownsAdapter = false;
    this.persistence = undefined;
    this.initializing = undefined;
  }
}
