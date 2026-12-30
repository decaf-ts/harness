import "reflect-metadata";
import { stat } from "node:fs/promises";
import { resolve as resolvePath } from "node:path";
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
  DEVICE_MAX_RANK,
  remoteRestrictionsActive,
} from "../context/remote-access";
import {
  PERMISSION_PRESET_CHANNEL,
  PERMISSION_PRESET_EVENT,
} from "../events/interaction-events";
import { asHarnessError } from "../../../shared/errors";
import type { SessionLogService } from "../session/SessionLogService";
import type { Session } from "../../../shared/session/models";
import { ESCALATING_TOOLS, judgeEscalation } from "../tools/escalation";
import {
  SandboxPolicyService,
  type SandboxMode,
} from "../tools/SandboxPolicy";
import { judgeLinkedWrite } from "../tools/sandboxWrite";
import { shownPath } from "../tools/shownPath";
import { PermissionPresetError } from "./errors";
import { PermissionSelection } from "./models";
import {
  CUSTOM_PRESET,
  PERMISSION_MODE_PRESETS,
  type PermissionCatalog,
  type PermissionCatalogOption,
  type PermissionMode,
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
  ask: {
    name: "Ask before changes",
    sandbox: "workspace-write",
    approval: "ask",
    description: "Every change inside the workspace requires approval.",
  },
  "workspace-write": {
    allow: "edits",
    name: "Workspace write",
    sandbox: "workspace-write",
    approval: "ask",
    description:
      "Write inside the workspace; wider actions require approval.",
  },
  auto: {
    name: "Auto",
    sandbox: "workspace-write",
    approval: "ask",
    allow: "all",
    description:
      "Act inside the workspace without prompts when the sandbox confines commands.",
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

export { DEVICE_MAX_RANK };

/** Message shown when a device asks for a mode above its ceiling. */
export const DEVICE_MODE_REFUSAL =
  "A device cannot use a mode above auto; only a person at the computer may widen this conversation past auto.";

/** Message shown when a device tries to approve a widening above its ceiling. */
export const DEVICE_APPROVAL_WAIT_MESSAGE =
  "This approval waits for the person at the computer to approve it.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/**
 * Tools of the model that change plugins, settings, providers, schedules, runners, commands,
 * jobs or the mode. A device never approves them; the allowlist below is default-deny for
 * everything that is not an ordinary workspace/command tool or a preset within the ceiling.
 */
export const DEVICE_FORBIDDEN_APPROVAL_TOOLS: readonly string[] = [
  "harness_plugins",
  "harness_improve",
  "harness_creator",
  "creator_plan",
  "creator_build",
  "creator_apply",
  "creator_rollback",
  "schedule_create",
  "schedule_edit",
  "pstack_models",
  "pstack_roles",
  "pstack_subagent",
  "pstack_interrupt",
  "git_worktree",
  "mnemon_view_action",
  "create_goal",
  "update_goal",
  "harness_settings",
  "providers_configure",
  "runners_register",
  "commands_manage",
];

/** Ordinary tools a device may approve: one workspace change, one command, one job or one terminal call. */
export const DEVICE_APPROVABLE_TOOLS: ReadonlySet<string> = new Set([
  "shell",
  "bash_persistent",
  "pty",
  "job_create",
  "job_kill",
  "fs_write",
  "fs_edit",
  "str_replace",
  "apply_patch",
  "terminal_create",
  "terminal_send",
  "terminal_signal",
  "terminal_close",
  "terminal_resize",
]);

/**
 * @description Whether one approval needs the person at the computer
 * @summary Default-deny for the model's management tools: a device may approve only an ordinary
 * workspace/command tool, or a preset widening within its ceiling. Everything else, including
 * plugins, creator, settings, providers, schedules, runners, commands, jobs management and MCP
 * tools, waits for the person at the computer.
 * @param {unknown} toolName - tool the approval is for.
 * @param {unknown} args - arguments of the call.
 * @param {Record<string, PermissionPresetSpec>} [presets] - the configured catalog.
 * @return {boolean} true when a device may not approve it.
 * @function approvalWidensPastDevice
 * @category Interaction
 */
export function approvalWidensPastDevice(
  toolName: unknown,
  args: unknown,
  presets: Record<string, PermissionPresetSpec> = DEFAULT_PERMISSION_PRESETS
): boolean {
  if (!remoteRestrictionsActive()) return false;
  const name = typeof toolName === "string" ? toolName : "";
  if (!name) return true;
  if (name === "permission_preset") {
    if (!isRecord(args) || args.action !== "set") return false;
    const key = String(args.preset);
    const spec = Object.hasOwn(presets, key) ? presets[key] : undefined;
    return !spec || rankOf(spec) > DEVICE_MAX_RANK;
  }
  if (name === "harness_plugins") {
    return !(isRecord(args) && args.action === "list");
  }
  if (DEVICE_FORBIDDEN_APPROVAL_TOOLS.includes(name)) return true;
  if (!DEVICE_APPROVABLE_TOOLS.has(name)) return true;
  if (isRecord(args) && args.sandbox_permissions === "danger-full-access") return true;
  return false;
}

const FILE_EDIT_TOOLS: ReadonlySet<string> = new Set([
  "fs_write",
  "fs_edit",
  "str_replace",
  "apply_patch",
]);

const COMMAND_TOOLS: ReadonlySet<string> = new Set([
  "shell",
  "bash_persistent",
  "pty",
  "job_create",
  "terminal_create",
  "terminal_send",
]);

/** Tools that write one file, named in `path`, and can write it where a link leads. */
const LINK_WRITE_TOOLS: ReadonlySet<string> = new Set([
  "fs_write",
  "fs_edit",
  "str_replace",
]);

/** Whether a conversation is a copy that goes on by itself: a fork or a rewind. */
function detachedFromParent(session: Session): boolean {
  return session.origin === "fork" || session.origin === "rewind";
}

/** How wide one preset is; a higher number allows more without asking. */
function rankOf(spec: PermissionPresetSpec): number {
  if (spec.sandbox === "read-only") return 0;
  if (spec.sandbox === "danger-full-access") return 4;
  return spec.allow === "all" ? 3 : spec.allow === "edits" ? 2 : 1;
}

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
  private adapterRequested = false;

  /**
   * Whether only a verified human may widen a preset outside a tool approval.
   * The web surface sets it, so a command line cannot widen its own session.
   */
  humanWidening = false;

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
    this.adapterRequested = config.adapter !== undefined;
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

  /**
   * @description Replace the preset of sessions that never selected one
   * @param {string} preset - a preset of the catalog.
   * @return {void}
   * @throws {PermissionPresetError} for an unknown preset.
   */
  setDefaultPreset(preset: string): void {
    this.resolve(preset);
    this.config = { ...this.config, defaultPreset: preset };
  }

  /**
   * @description The preset the server applies to one session
   * @summary A session without a selection takes its parent's, then the default.
   * A subagent or team child is never wider than its parent; a fork or rewind
   * child may select its own.
   * @param {string} sessionId - session to resolve.
   * @return {Promise<{preset: string, selected: boolean}>} the preset, and
   * whether a selection in the lineage (rather than the default) produced it.
   */
  async effective(
    sessionId: string,
    seen: Set<string> = new Set()
  ): Promise<{ preset: string; selected: boolean }> {
    seen.add(sessionId);
    const stored = await this.selection(sessionId);
    const own = stored.updatedAt ? stored.preset : undefined;
    const session = await this.sessions
      .getSession(sessionId)
      .catch(() => undefined);
    const clamp = async (
      result: { preset: string; selected: boolean }
    ): Promise<{ preset: string; selected: boolean }> => {
      const ceiling = this.deviceCeiling();
      if (
        !ceiling ||
        rankOf(this.resolve(result.preset)) <= DEVICE_MAX_RANK ||
        !(await this.deviceControlled(sessionId))
      ) {
        return result;
      }
      return { preset: ceiling, selected: true };
    };
    const parentId = session?.parentSessionId;
    if (!parentId || seen.has(parentId)) {
      return clamp({ preset: own ?? this.defaultPreset, selected: !!own });
    }
    const parent = await this.effective(parentId, seen);
    const keepOwn =
      own &&
      (detachedFromParent(session) ||
        rankOf(this.resolve(own)) < rankOf(this.resolve(parent.preset)));
    return clamp(keepOwn ? { preset: own, selected: true } : parent);
  }

  /**
   * The highest preset of the catalog a device may use (rank at most {@link DEVICE_MAX_RANK}).
   */
  private deviceCeiling(): string | undefined {
    let best: { name: string; rank: number } | undefined;
    for (const [name, spec] of Object.entries(this.presets)) {
      const rank = rankOf(spec);
      if (rank > DEVICE_MAX_RANK) continue;
      if (!best || rank > best.rank) best = { name, rank };
    }
    return best?.name;
  }

  /** Whether this session or any ancestor was opened from a remote device. */
  private async deviceControlled(sessionId: string): Promise<boolean> {
    const seen = new Set<string>();
    let current: string | undefined = sessionId;
    for (let depth = 0; current && depth < 64 && !seen.has(current); depth += 1) {
      seen.add(current);
      const session: Session | undefined = await this.sessions
        .getSession(current)
        .catch(() => undefined);
      if (!session) return false;
      if (session.deviceOrigin === true) return true;
      current = session.parentSessionId;
    }
    return false;
  }

  /**
   * @description Refuse a preset above the device ceiling for a device or a device-origin
   * conversation
   * @param {string} sessionId - session the preset applies to.
   * @param {string} preset - preset about to be applied.
   * @param {boolean} [device] - true when the caller is an admitted device.
   * @return {Promise<void>} resolves when the preset is allowed.
   * @throws {PermissionPresetError} status 403 when the ceiling would be crossed.
   * @method
   */
  /** Whether one approval would widen a conversation past what a device may use. */
  countsAsDeviceWidening(toolName: unknown, args: unknown): boolean {
    return approvalWidensPastDevice(toolName, args, this.presets);
  }

  /**
   * @description Whether a conversation is in the mode above the device ceiling
   * @summary Used before a device writes in a conversation the person left in full.
   * @param {string} sessionId - session to inspect.
   * @return {Promise<boolean>} true when the effective mode is above {@link DEVICE_MAX_RANK}.
   * @method
   */
  async isFullMode(sessionId: string): Promise<boolean> {
    const { preset } = await this.effective(sessionId);
    return rankOf(this.resolve(preset)) > DEVICE_MAX_RANK;
  }

  /** Plain message shown when a device approval must wait for the person at the computer. */
  get deviceApprovalWaitMessage(): string {
    return DEVICE_APPROVAL_WAIT_MESSAGE;
  }

  /**
   * @description Remove the stored permission selection of a conversation
   * @summary Called when the conversation is deleted for good. A missing row is
   * ignored.
   * @param {string} sessionId - conversation whose selection leaves.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>}
   * @method
   * @memberOf PermissionPresetService
   */
  async forgetSession(
    sessionId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!isNonEmptyString(sessionId)) return;
    await this.ensureReady();
    try {
      await this.repo().delete(sessionId, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
    }
  }

  /**
   * @description Refuse a preset above the ceiling of a device
   * @summary The one refusal for a preset a remote device may not use; the
   * message names the preset and the ceiling of the device.
   * @param {string} preset - preset above the ceiling.
   * @return {never} always throws.
   * @throws {PermissionPresetError} status 403.
   * @private
   */
  private refuseDevicePreset(preset: string): never {
    const ceiling = this.deviceCeiling() ?? "auto";
    throw new PermissionPresetError(
      `A device cannot use the "${preset}" mode; the most a device may use is "${ceiling}". Only a person at the computer may widen this conversation past "${ceiling}".`,
      403
    );
  }

  /**
   * @description Whether a preset is over the ceiling of a remote device
   * @summary For a preset with no conversation, such as an agent profile being
   * written: a device may not choose or store a preset wider than its ceiling.
   * @param {string} preset - preset about to be stored or applied.
   * @param {boolean} [device=false] - true when an admitted device asks.
   * @return {void} resolves when the preset is within the ceiling.
   * @throws {PermissionPresetError} status 403 when the preset is over the ceiling.
   * @method
   */
  assertPresetAllowedForDevice(preset: string, device: boolean = false): void {
    const spec = this.resolve(preset);
    if (rankOf(spec) <= DEVICE_MAX_RANK) return;
    if (device) this.refuseDevicePreset(preset);
  }

  /**
   * @description Whether a preset is wider than the default preset of the server
   * @summary The one comparison used when a mode is stored outside a
   * conversation, where a human approval is required to widen past the default.
   * @param {string} preset - preset about to be stored or applied.
   * @return {boolean} true when the preset allows more than the default.
   * @method
   */
  widerThanDefault(preset: string): boolean {
    return (
      rankOf(this.resolve(preset)) >
      rankOf(this.resolve(this.defaultPreset))
    );
  }

  async assertDeviceAllowed(
    sessionId: string,
    preset: string,
    device: boolean = false
  ): Promise<void> {
    await this.sessions.assertDeviceMayWrite(sessionId, device);
    const spec = this.resolve(preset);
    if (rankOf(spec) <= DEVICE_MAX_RANK) return;
    if (device || (await this.deviceControlled(sessionId))) {
      this.refuseDevicePreset(preset);
    }
  }

  /**
   * @description Put the sandbox of a session in the state its preset asks for
   * @summary The sandbox override lives in memory, so this runs before every
   * tool call: a selection survives a restart and reaches child sessions.
   * @param {string} sessionId - session to apply.
   * @return {Promise<string>} the effective preset.
   */
  async apply(sessionId: string): Promise<string> {
    const { preset, selected } = await this.effective(sessionId);
    if (selected) this.applySandbox(sessionId, this.resolve(preset));
    return preset;
  }

  /**
   * @description Whether a preset allows more than the session has now
   * @param {string} sessionId - session to compare with.
   * @param {string} preset - preset about to be selected.
   * @return {Promise<boolean>} `true` when selecting it widens the session.
   */
  async widens(sessionId: string, preset: string): Promise<boolean> {
    const current = (await this.effective(sessionId)).preset;
    return rankOf(this.resolve(preset)) > rankOf(this.resolve(current));
  }

  /**
   * @description The verdict of the session's preset on one tool call
   * @param {object} payload - session, tool name and arguments.
   * @return {Promise<"allow" | "ask" | object | undefined>} `allow` skips the
   * prompt, `ask` forces one (the model widening its preset, one call asking
   * for a wider sandbox mode, or one write a link takes out of the workspace;
   * the last two are recorded on the payload), `{ deny }`
   * refuses without a prompt, `undefined` leaves the tool's own approval rule.
   */
  async authorize(payload: {
    sessionId?: string;
    workspaceRoot?: string;
    tool: { name: string };
    call: { args?: unknown };
    ask?: { reason?: string };
    escalation?: { mode?: SandboxMode; writeTarget?: string; reason: string };
  }): Promise<"allow" | "ask" | { deny: string } | undefined> {
    if (!payload.sessionId) return undefined;
    const { preset, selected } = await this.effective(payload.sessionId);
    const spec = this.resolve(preset);
    if (selected) this.applySandbox(payload.sessionId, spec);
    const name = payload.tool.name;
    // First: no preset, default or guard mode skips the prompt of a wider call.
    if (ESCALATING_TOOLS.has(name) || LINK_WRITE_TOOLS.has(name)) {
      const escalation = ESCALATING_TOOLS.has(name)
        ? await this.escalationOf(payload.sessionId, payload.call)
        : await this.linkedWriteOf(
            payload.sessionId,
            payload.workspaceRoot,
            name,
            payload.call
          );
      if (escalation && "refusal" in escalation) {
        return { deny: escalation.refusal };
      }
      if (escalation) {
        payload.ask = { reason: escalation.reason };
        payload.escalation = escalation;
        return "ask";
      }
    }
    if (name === "permission_preset") {
      const args = (payload.call.args ?? {}) as Record<string, unknown>;
      const target = this.presets[String(args["preset"])];
      return args["action"] === "set" && target && rankOf(target) > rankOf(spec)
        ? "ask"
        : undefined;
    }
    // A deployment default nobody chose only sets the sandbox, except the
    // workspace edits of the web surface.
    if (!selected && (!this.humanWidening || spec.approval === "never")) {
      return undefined;
    }
    if (spec.approval === "never") return "allow";
    if (spec.allow === "edits" && FILE_EDIT_TOOLS.has(name)) return "allow";
    if (spec.allow !== "all" || name === "harness_plugins") return undefined;
    return COMMAND_TOOLS.has(name) && !this.sandboxEnforced()
      ? undefined
      : "allow";
  }

  /**
   * Judges the wider mode one call asks for. A child that did not detach from
   * its parent never goes above the parent's sandbox mode.
   */
  private async escalationOf(
    sessionId: string,
    call: { args?: unknown }
  ): Promise<ReturnType<typeof judgeEscalation>> {
    const args = (call.args ?? {}) as Record<string, unknown>;
    if (args["sandbox_permissions"] === undefined) return undefined;
    const sandbox = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    return judgeEscalation(
      args,
      sandbox.resolve({ sessionId }).mode,
      await this.parentMode(sessionId, sandbox)
    );
  }

  /** Sandbox mode of the parent a session did not detach from, its upper limit. */
  private async parentMode(
    sessionId: string,
    sandbox: SandboxPolicyService
  ): Promise<SandboxMode | undefined> {
    const session = await this.sessions
      .getSession(sessionId)
      .catch(() => undefined);
    const parentId = session?.parentSessionId;
    if (!parentId || detachedFromParent(session)) {
      return undefined;
    }
    const parent = await this.effective(parentId);
    return parent.selected
      ? this.resolve(parent.preset).sandbox
      : sandbox.resolve({ sessionId: parentId }).mode;
  }

  /**
   * Judges a write that a link takes out of the workspace: the user is asked for
   * the real place, and data of the server or a loop is refused at once. Every
   * other write is left to the tool.
   */
  private async linkedWriteOf(
    sessionId: string,
    workspaceRoot: string | undefined,
    tool: string,
    call: { args?: unknown }
  ): Promise<
    { refusal: string } | { writeTarget: string; reason: string } | undefined
  > {
    const { path } = (call.args ?? {}) as Record<string, unknown>;
    if (!workspaceRoot || typeof path !== "string" || !path) return undefined;
    const sandbox = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    if (!sandbox.isConfigured()) return undefined;
    const judged = await judgeLinkedWrite(
      sandbox.resolve({ sessionId, workspaceRoot }),
      { path: resolvePath(workspaceRoot, path), subject: shownPath(path) }
    );
    if (!judged || "refusal" in judged) return judged;
    const target = judged.outside;
    const found = await stat(target).catch(
      (error: NodeJS.ErrnoException) => error
    );
    const exists = !(found instanceof Error);
    // Nobody is asked about a write that cannot work.
    if (exists ? !found.isFile() : found.code !== "ENOENT" || tool !== "fs_write") {
      return {
        refusal: `${shownPath(path)} leads outside the workspace, to ${shownPath(target)}, where there is no file this tool can write`,
      };
    }
    const cap = await this.parentMode(sessionId, sandbox);
    if (cap && cap !== "danger-full-access") {
      return {
        refusal: `${shownPath(path)} leads outside the workspace through a link, and a child session is never wider than its parent`,
      };
    }
    return {
      writeTarget: target,
      reason:
        `This would ${exists ? "change" : "create"} the file ${shownPath(target)}, outside the workspace. ` +
        `The path ${shownPath(path)} goes through a link that leads there. ` +
        "Allowing covers this call only.",
    };
  }

  /**
   * @description Whether an OS sandbox confines commands on this machine
   * @return {boolean} `false` when only the logical policy is available.
   */
  sandboxEnforced(): boolean {
    try {
      return Service.get<SandboxPolicyService>(
        "harness-sandbox-policy"
      ).isEnforced();
    } catch {
      return false;
    }
  }

  /**
   * @description Store the mode of an agent in the conversation born for it
   * @summary Runs before a turn of a conversation that has an agent, and stores
   * the mode once: a selection already there always stands. A fork or a rewind
   * starts from the effective mode of its source, and a conversation that already
   * had a turn keeps what it has; in both, a mode of the agent is stored only when
   * nobody in the lineage chose one and it is not wider than what applies now.
   * A mode stored at birth is narrowed to what the conversation may use: never
   * wider than its parent, and never above the ceiling of a device that opened
   * it. It narrows instead of refusing, so a called agent runs at the mode its
   * caller may have.
   * @param {string} sessionId - conversation about to run.
   * @param {PermissionMode} mode - approval mode of its agent.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<void>} resolves once the mode of the conversation is settled.
   * @method
   * @memberOf PermissionPresetService
   */
  async startAgent(
    sessionId: string,
    mode: PermissionMode,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if ((await this.selection(sessionId, ...args)).updatedAt) return;
    let preset: string = PERMISSION_MODE_PRESETS[mode];
    const session = await this.sessions.getSession(sessionId, ...args);
    const born =
      !detachedFromParent(session) &&
      !(await this.sessions.history(sessionId, ...args)).some(
        (event) => event.type === "turn/start"
      );
    if (!born) {
      const { selected } = await this.effective(sessionId);
      if (selected || (await this.widens(sessionId, preset))) return;
    } else if (session.parentSessionId) {
      const parent = await this.effective(session.parentSessionId);
      if (
        rankOf(this.resolve(preset)) > rankOf(this.resolve(parent.preset))
      ) {
        preset = parent.preset;
      }
    }
    const ceiling = this.deviceCeiling();
    if (
      born &&
      ceiling &&
      rankOf(this.resolve(preset)) > DEVICE_MAX_RANK &&
      (await this.deviceControlled(sessionId))
    ) {
      preset = ceiling;
    }
    await this.select(sessionId, preset, ...args);
  }

  /**
   * @description Check the start of an agent by a person
   * @summary An agent whose mode is wider than the default of the conversations
   * takes the check of a widening before anything is created. Asked by a team
   * run, a workflow and a task that a person starts. What the server starts by
   * itself has no person to ask, and a called agent is never wider than the
   * conversation that called it, so neither asks.
   * @param {PermissionMode} [mode] - approval mode of the agent; absent follows the default.
   * @param {function(): Promise<unknown>} [approve] - the human check, given
   * when a person starts the agent; it throws when the check fails.
   * @return {Promise<void>} resolves when the agent may start.
   * @method
   * @memberOf PermissionPresetService
   */
  async approveAgentStart(
    mode: PermissionMode | undefined,
    approve: (() => Promise<unknown>) | undefined
  ): Promise<void> {
    if (!mode || !approve) return;
    if (this.widerThanDefault(PERMISSION_MODE_PRESETS[mode])) await approve();
  }

  /**
   * @description Select the preset of a conversation for a person
   * @summary The one way a person changes a mode, whatever route or call brings
   * the choice: the device ceiling first, then `verify` when the preset allows
   * more than what applies now, then the selection. Narrowing is free.
   * @param {string} sessionId - conversation to change.
   * @param {string} preset - preset to select.
   * @param {object} person - who chooses.
   * @param {boolean} person.device - true when an admitted device asks.
   * @param {function(): Promise<unknown>} person.verify - the human check; it
   * throws when the person did not pass it.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<PermissionSelectionSnapshot>} the stored selection.
   * @throws {PermissionPresetError} status 403 above the device ceiling.
   * @method
   * @memberOf PermissionPresetService
   */
  async selectForPerson(
    sessionId: string,
    preset: string,
    person: { device: boolean; verify: () => Promise<unknown> },
    ...args: MaybeContextualArg<any>
  ): Promise<PermissionSelectionSnapshot> {
    await this.assertDeviceAllowed(sessionId, preset, person.device);
    if (await this.widens(sessionId, preset)) await person.verify();
    return this.selectBy(sessionId, preset, person.device, ...args);
  }

  async select(
    sessionId: string,
    preset: string,
    ...args: MaybeContextualArg<any>
  ): Promise<PermissionSelectionSnapshot> {
    return this.selectBy(sessionId, preset, false, ...args);
  }

  /**
   * @description Select the preset of a session, refusing the device ceiling for a device call
   * @param {string} sessionId - session to change.
   * @param {string} preset - preset to select.
   * @param {boolean} device - true when an admitted device asks.
   * @param {...MaybeContextualArg<any>} args trailing decaf contextual arguments.
   * @return {Promise<PermissionSelectionSnapshot>} the stored selection.
   * @method
   */
  async selectBy(
    sessionId: string,
    preset: string,
    device: boolean,
    ...args: MaybeContextualArg<any>
  ): Promise<PermissionSelectionSnapshot> {
    const { log } = (await this.logCtx(args, "select", true)).for(this.select);
    if (!isNonEmptyString(sessionId)) {
      throw new PermissionPresetError(
        "A permission selection requires a non-empty session id"
      );
    }
    this.sessions.assertNotDeleted(sessionId);
    const spec = this.resolve(preset);
    await this.assertDeviceAllowed(sessionId, preset, device);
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
    // A conversation not created yet has no row; the selection waits for it.
    const started = await this.sessions.getSession(sessionId).then(
      () => true,
      () => false
    );
    if (started) {
      await this.sessions.append(
        sessionId,
        PERMISSION_PRESET_EVENT,
        { preset, sandbox: spec.sandbox, approval: spec.approval },
        ...args
      );
    }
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
    if (adapter && this.adapterRequested && adapter.flavour !== config.adapter) {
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
    const { HarnessFilesystemAdapter } = await import(
      "../persistence/HarnessFilesystemAdapter"
    );
    const adapter = new HarnessFilesystemAdapter(
      {
        user: "harness",
        rootDir: config.root,
        watch: config.watch,
      },
      config.alias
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
