/**
 * @module harness-voice/ui/services/settings.service
 * @description The stored settings as the section reads and saves them.
 */
import { Injectable, computed, effect, inject, signal, untracked } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { DcfHarnessSettingsSaveQueueService, withinLimit } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import {
  voiceUnknownLanguage,
  type VoiceEngineId,
  type VoiceSettings,
  type VoiceStatusView,
} from "../../shared/models/VoiceSettings";
import { languageName } from "../helpers/format";
import { VOICE_SETTINGS_TRANSPORT } from "../transport/voice.client";

/** The fields of the row. */
export type VoiceSettingsValues = { -readonly [K in keyof VoiceSettings]: VoiceSettings[K] };

const KEY = "voice.settings";

/** What a failure says, for the screen. */
export const reasonOf = (error: unknown): string =>
  // The `[Name][code]` a `BaseError` puts before its message is not for the screen.
  (error instanceof Error ? error.message : String(error)).replace(/^(?:\[[^\]]*\])+ /, "");

/**
 * @description The settings of the section: one patch for each change
 * @summary A refused value stays on the screen, with the reason under its field.
 * @class DcfHarnessVoiceSettingsService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessVoiceSettingsService {
  private readonly transport = inject(VOICE_SETTINGS_TRANSPORT);
  private readonly queue = inject(DcfHarnessSettingsSaveQueueService);

  /** `null` while they are read. */
  readonly values = signal<VoiceSettingsValues | null>(null);
  readonly loadError = signal("");
  /** Reason of each field the server refused. */
  readonly errors = signal<Readonly<Record<string, string>>>({});
  /** Goes up when something was installed or removed, so the other cards read again. */
  readonly installs = signal(0);

  /** Whether the plugin of the page is on: while it is off the engine is not asked. */
  readonly active = signal(true);
  /** What the server answered about the saved row; `null` until the first answer. The last one stays while it is asked again. */
  private readonly answer = signal<VoiceStatusView | null>(null);
  /** The answer while it is about the choice on the screen. */
  private readonly current = computed(() => {
    const answer = this.answer();
    return answer && answer.backend === this.values()?.backend ? answer : null;
  });
  /** The engine a dictation would use; the chosen one until the server answers. */
  readonly engine = computed<VoiceEngineId | "">(() => this.current()?.resolved ?? this.values()?.backend ?? "");
  /** Translation key of why the browser takes the place of the chosen engine; empty when it does not. */
  readonly fallback = computed(() => this.current()?.fallback ?? "");
  /** The whole row: a saved change also asks again about an engine that had failed. */
  private readonly inputs = computed(() => JSON.stringify(this.values()));
  private readonly translate = inject(TranslateService);
  /** The language of the application, which the server is told. */
  private readonly language = toSignal(this.translate.onLangChange);
  private readonly application = computed(() => {
    this.language();
    return this.translate.currentLang ?? "";
  });
  /** Name of the language to recognise, for the sentences that say an engine does not know it. */
  readonly languageName = computed(() => languageName(this.values()?.language ?? "auto", this.application()));
  /** That name while the chosen engine does not know the language; empty when it does. */
  readonly unknownLanguage = computed(() => {
    const values = this.values();
    if (!values) return "";
    const tag = values.language === "auto" ? this.application() : values.language;
    return voiceUnknownLanguage(values.backend, tag) ? this.languageName() : "";
  });
  /** Goes up at each question, so only the last answer counts. */
  private asked = 0;

  /** The row as the server has it. */
  private stored: VoiceSettingsValues | null = null;

  constructor() {
    effect(() => {
      this.active();
      this.inputs();
      this.installs();
      this.language();
      if (!this.active()) return;
      untracked(() => void this.askEngine());
    });
  }

  /** Asks the server which engine a dictation would use, after what was just chosen is saved. */
  async askEngine(): Promise<void> {
    if (!this.active() || !this.values()) return;
    const turn = ++this.asked;
    try {
      await this.settled();
      const answer = await withinLimit(this.transport.status());
      if (turn === this.asked) this.answer.set(answer);
    } catch {
      // Without an answer the last one about this engine stays, else the chosen engine is named; a test says what failed.
    }
  }

  /** Resolves once no save is left to send. */
  settled(): Promise<void> {
    return this.queue.settled(KEY);
  }

  /** Puts the saved value of a field back, and forgets why it was refused. */
  revert(field: keyof VoiceSettingsValues): void {
    this.clear([field]);
    this.values.update((values) => values && ({ ...values, [field]: this.stored?.[field] } as VoiceSettingsValues));
  }

  /** Reads them again; a save still waiting goes first. */
  async load(): Promise<void> {
    this.values.set(null);
    this.loadError.set("");
    this.errors.set({});
    try {
      await this.queue.settled(KEY);
      this.stored = (await withinLimit(this.transport.settings())) as VoiceSettingsValues;
      this.values.set(this.stored);
    } catch (error: unknown) {
      this.loadError.set(reasonOf(error));
    }
  }

  /** Reads what the server changed by itself (a removed model, the graphics card). */
  async reload(): Promise<void> {
    if (!this.values() || this.queue.busy(KEY)) return;
    const stored = await this.transport.settings().catch(() => undefined);
    if (stored && !this.queue.busy(KEY)) this.merge(stored);
  }

  /** Shows the change at once and sends these fields only. */
  save(patch: Partial<VoiceSettingsValues>): Promise<void> {
    this.clear(Object.keys(patch));
    this.values.update((values) => values && ({ ...values, ...patch } as VoiceSettingsValues));
    return this.queue.push(KEY, patch, (next) => this.send(next), {
      merge: (waiting, next) => ({ ...waiting, ...next }),
    });
  }

  private async send(patch: Partial<VoiceSettingsValues>): Promise<void> {
    try {
      this.merge(await withinLimit(this.transport.save(patch)));
    } catch (error: unknown) {
      const reason = reasonOf(error);
      this.errors.update((all) => ({ ...all, ...Object.fromEntries(Object.keys(patch).map((key) => [key, reason])) }));
    }
  }

  /** The stored row, under what was typed and refused or still waits. */
  private merge(stored: VoiceSettings): void {
    this.stored = stored as VoiceSettingsValues;
    const shown = this.values() as Record<string, unknown> | null;
    const typed = Object.fromEntries(Object.keys(this.errors()).map((key) => [key, shown?.[key]]));
    this.values.set({ ...stored, ...typed, ...this.queue.waiting<object>(KEY) } as VoiceSettingsValues);
  }

  private clear(keys: string[]): void {
    this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !keys.includes(key))));
  }
}
