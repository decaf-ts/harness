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
import { SELECT_DEFAULT_VALUE } from "@decaf-ts/harness-plugin-sdk/utils";
import { terminalSettingsOf } from "../../shared/settings";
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
    return this.settingsOf(row);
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
    const previous = this.settingsOf(current);
    const merged = this.merge(current, validated);
    const saved = await this.repo().update(
      new TerminalSettings(merged),
      ...ctxArgs
    );
    const next = this.settingsOf(saved);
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
        result[key] = key === "fontFamily" ? this.fontOf(value) : value;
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

  /** `default` is the value of the default entry of the font select, never the name of a font. */
  private fontOf(value: string): string {
    return value === SELECT_DEFAULT_VALUE ? "" : value;
  }

  /** Settings of a row, one already stored with the font `default` included. */
  private settingsOf(row: TerminalSettings): TerminalSettingsData {
    const settings = terminalSettingsOf(row);
    return { ...settings, fontFamily: this.fontOf(settings.fontFamily) };
  }

  private merge(
    current: TerminalSettings,
    patch: Partial<TerminalSettingsData>
  ): TerminalSettingsData {
    const base = this.settingsOf(current);
    return { ...base, ...patch };
  }

  /** The row created when there is none: the only one that takes values of the environment. */
  private firstRow(): TerminalSettings {
    const { questions, approval, surface } = TerminalEnvironment.terminal;
    return new TerminalSettings({
      questionsEnabled: questions.enabled,
      questionTimeoutMs: questions.timeoutMs,
      approvalEnabled: approval.enabled,
      approvalTimeoutMs: approval.timeoutMs,
      surfaceEnabled: surface.enabled,
    });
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
      return this.repo().create(this.firstRow(), ...args);
    }
  }
}
