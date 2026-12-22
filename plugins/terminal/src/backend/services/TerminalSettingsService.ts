import "reflect-metadata";
import {
  ModelService,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { TERMINAL_DEFAULTS } from "../../shared/constants";
import {
  TERMINAL_SETTINGS_ID,
  TerminalSettings,
} from "../../shared/models/TerminalSettings";
import type {
  TerminalSettingsData,
  TerminalSettingsPatch,
} from "../../shared/live";
import { TerminalError } from "../../shared/errors";
import { TerminalEnvironment } from "../config";
import { TerminalInteractionService } from "./TerminalInteractionService";
import { TerminalApprovalService } from "./TerminalApprovalService";
import {
  TerminalLiveService,
  withTerminalContext,
} from "./TerminalLiveService";

function invalid(message: string): TerminalError {
  return new TerminalError(message, "TerminalValidationError", 400);
}

/** Listener called after a settings update was persisted and applied. */
export type TerminalSettingsListener = (
  next: TerminalSettingsData,
  previous: TerminalSettingsData
) => void;

const BOOLEAN_FIELDS = [
  "enabled",
  "questionsEnabled",
  "approvalEnabled",
  "surfaceEnabled",
  "agentTools",
] as const;

const STRING_FIELDS = ["shell", "shellArgs", "fontFamily"] as const;

const TIMEOUT_FIELDS = ["questionTimeoutMs", "approvalTimeoutMs"] as const;

/**
 * @description Persisted terminal settings and their live application
 * @summary Backed by the {@link TerminalSettings} singleton row (`id`
 * `"terminal"`): `get` creates the row from the environment-backed defaults
 * when absent, `update` validates a patch (font size 10..20, string and
 * boolean fields, non-negative integer timeouts), persists it, applies the
 * question and approval values to the live services, pushes a `settings` stream
 * event to open pages and notifies registered listeners. Registered as
 * `harness-terminal-settings`.
 * @class TerminalSettingsService
 * @extends Service
 * @category Plugins
 * @memberOf module:harness-terminal
 */
@service("harness-terminal-settings")
export class TerminalSettingsService extends Service {
  private persistence?: ModelService<TerminalSettings>;
  private readonly listeners = new Set<TerminalSettingsListener>();

  constructor() {
    super();
  }

  /**
   * @description Read the resolved settings, creating the row when absent
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalSettingsData>} the resolved settings.
   */
  async get(...args: MaybeContextualArg<any>): Promise<TerminalSettingsData> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const row = await this.ensure(...args);
    log.debug("Read terminal settings", { id: row.id });
    return this.project(row);
  }

  /**
   * @description Validate, persist and apply a settings patch
   * @param {TerminalSettingsPatch} patch - fields to change.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalSettingsData>} settings after the change.
   * @throws {TerminalError} (400) when a field is unknown or fails validation.
   */
  async update(
    patch: TerminalSettingsPatch,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalSettingsData> {
    const { log, ctxArgs } = (await this.logCtx(args, "update", true)).for(
      this.update
    );
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw invalid("A settings update requires an object body");
    }
    const validated = this.validatePatch(patch);
    const current = await this.ensure(...args);
    const previous = this.project(current);
    const merged = this.merge(current, validated);
    const saved = await this.repo().update(
      new TerminalSettings({
        id: TERMINAL_SETTINGS_ID,
        enabled: merged.enabled,
        questionsEnabled: merged.questionsEnabled,
        questionTimeoutMs: merged.questionTimeoutMs,
        approvalEnabled: merged.approvalEnabled,
        approvalTimeoutMs: merged.approvalTimeoutMs,
        surfaceEnabled: merged.surfaceEnabled,
        agentTools: merged.agentTools,
        shell: merged.shell,
        shellArgs: merged.shellArgs,
        fontFamily: merged.fontFamily,
        fontSize: merged.fontSize,
      }),
      ...ctxArgs
    );
    const next = this.project(saved);
    log.info("Updated terminal settings", {
      fields: Object.keys(validated).sort(),
    });
    this.notifyApplied(next, previous, ...ctxArgs);
    return next;
  }

  private notifyApplied(
    next: TerminalSettingsData,
    previous: TerminalSettingsData,
    ...args: MaybeContextualArg<any>
  ): void {
    this.applyLive(next, ...args);
    for (const listener of [...this.listeners]) {
      try {
        listener(next, previous);
      } catch {
        // A listener failure must not roll back the persisted settings.
      }
    }
  }

  /**
   * @description Apply settings values to the live terminal services
   * @param {TerminalSettingsData} settings - settings to apply.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {void}
   */
  applyLive(
    settings: TerminalSettingsData,
    ...args: MaybeContextualArg<any>
  ): void {
    this.logCtx(withTerminalContext(args), this.applyLive);
    try {
      const interactions = Service.get<TerminalInteractionService>(
        "harness-terminal-interactions"
      );
      interactions.configure(
        {
          questionTimeoutMs: settings.questionTimeoutMs,
          approvalTimeoutMs: settings.approvalTimeoutMs,
        },
        ...args
      );
    } catch {
      // Interaction service not built in this process.
    }
    try {
      const approvals = Service.get<TerminalApprovalService>(
        "harness-terminal-approvals"
      );
      approvals.configure(
        {
          enabled: settings.approvalEnabled,
          timeoutMs: settings.approvalTimeoutMs,
        },
        ...args
      );
    } catch {
      // Approval service not built in this process.
    }
    try {
      const live = Service.get<TerminalLiveService>("harness-terminal-live");
      live.settingsChanged(settings, ...args);
    } catch {
      // Live service not built in this process.
    }
  }

  /**
   * @description Subscribe to settings updates
   * @param {TerminalSettingsListener} listener - called after each persisted update.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {function(): void} disposer that unsubscribes the listener.
   */
  onChange(
    listener: TerminalSettingsListener,
    ...args: MaybeContextualArg<any>
  ): () => void {
    this.logCtx(withTerminalContext(args), this.onChange);
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private validatePatch(
    patch: Record<string, unknown>
  ): Partial<TerminalSettingsData> {
    const allowed = new Set<string>([
      ...BOOLEAN_FIELDS,
      ...STRING_FIELDS,
      ...TIMEOUT_FIELDS,
      "fontSize",
    ]);
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (!allowed.has(key)) {
        throw invalid(`Unknown terminal settings field "${key}"`);
      }
      if ((BOOLEAN_FIELDS as readonly string[]).includes(key)) {
        if (typeof value !== "boolean") {
          throw invalid(`${key} must be a boolean`);
        }
        result[key] = value;
        continue;
      }
      if ((STRING_FIELDS as readonly string[]).includes(key)) {
        if (typeof value !== "string") {
          throw invalid(`${key} must be a string`);
        }
        result[key] = value;
        continue;
      }
      if ((TIMEOUT_FIELDS as readonly string[]).includes(key)) {
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 0
        ) {
          throw invalid(`${key} must be a non-negative integer`);
        }
        result[key] = value;
        continue;
      }
      if (key === "fontSize") {
        const bounds = TERMINAL_DEFAULTS.live.fontSize;
        if (
          typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < bounds.min ||
          value > bounds.max
        ) {
          throw invalid(
            `fontSize must be an integer between ${bounds.min} and ${bounds.max}`
          );
        }
        result.fontSize = value;
      }
    }
    return result as Partial<TerminalSettingsData>;
  }

  private merge(
    current: TerminalSettings,
    patch: Partial<TerminalSettingsData>
  ): TerminalSettingsData {
    const base = this.project(current);
    return { ...base, ...patch };
  }

  private defaults(): TerminalSettingsData {
    const env = TerminalEnvironment.terminal;
    return {
      id: TERMINAL_SETTINGS_ID,
      enabled: true,
      questionsEnabled: env.questions.enabled,
      questionTimeoutMs: env.questions.timeoutMs,
      approvalEnabled: env.approval.enabled,
      approvalTimeoutMs: env.approval.timeoutMs,
      surfaceEnabled: env.surface.enabled,
      agentTools: false,
      shell: "",
      shellArgs: "",
      fontFamily: "",
      fontSize: TERMINAL_DEFAULTS.live.fontSize.default,
    };
  }

  private project(row: TerminalSettings): TerminalSettingsData {
    const defaults = this.defaults();
    return {
      id: row.id ?? TERMINAL_SETTINGS_ID,
      enabled: row.enabled ?? defaults.enabled,
      questionsEnabled: row.questionsEnabled ?? defaults.questionsEnabled,
      questionTimeoutMs: row.questionTimeoutMs ?? defaults.questionTimeoutMs,
      approvalEnabled: row.approvalEnabled ?? defaults.approvalEnabled,
      approvalTimeoutMs: row.approvalTimeoutMs ?? defaults.approvalTimeoutMs,
      surfaceEnabled: row.surfaceEnabled ?? defaults.surfaceEnabled,
      agentTools: row.agentTools === true,
      shell: typeof row.shell === "string" ? row.shell : "",
      shellArgs: typeof row.shellArgs === "string" ? row.shellArgs : "",
      fontFamily: typeof row.fontFamily === "string" ? row.fontFamily : "",
      fontSize:
        typeof row.fontSize === "number" && Number.isFinite(row.fontSize)
          ? row.fontSize
          : defaults.fontSize,
    };
  }

  private repo(): ModelService<TerminalSettings> {
    if (!this.persistence) {
      this.persistence = ModelService.forModel<
        TerminalSettings,
        ModelService<TerminalSettings>
      >(TerminalSettings);
    }
    return this.persistence;
  }

  private async ensure(
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalSettings> {
    try {
      return await this.repo().read(TERMINAL_SETTINGS_ID, ...args);
    } catch (error: unknown) {
      if (!(error instanceof NotFoundError)) throw error;
      const defaults = this.defaults();
      return this.repo().create(
        new TerminalSettings({
          id: TERMINAL_SETTINGS_ID,
          enabled: defaults.enabled,
          questionsEnabled: defaults.questionsEnabled,
          questionTimeoutMs: defaults.questionTimeoutMs,
          approvalEnabled: defaults.approvalEnabled,
          approvalTimeoutMs: defaults.approvalTimeoutMs,
          surfaceEnabled: defaults.surfaceEnabled,
          agentTools: defaults.agentTools,
          shell: defaults.shell,
          shellArgs: defaults.shellArgs,
          fontFamily: defaults.fontFamily,
          fontSize: defaults.fontSize,
        }),
        ...args
      );
    }
  }
}
