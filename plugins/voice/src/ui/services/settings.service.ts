/**
 * @module harness-voice/ui/services/settings.service
 * @description The stored settings as the section reads and saves them.
 */
import { Injectable, inject, signal } from "@angular/core";
import { DcfHarnessSettingsSaveQueueService, withinLimit } from "@decaf-ts/harness-core/ui";
import type { VoiceSettings } from "../../shared/models/VoiceSettings";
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

  /** Reads them again; a save still waiting goes first. */
  async load(): Promise<void> {
    this.values.set(null);
    this.loadError.set("");
    this.errors.set({});
    try {
      await this.queue.settled(KEY);
      this.values.set((await withinLimit(this.transport.settings())) as VoiceSettingsValues);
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
      return;
    }
    // The server takes the remote engine only with an address: it is sent again once there is one.
    if (patch.endpoint && this.errors()["backend"] && this.values()?.backend === "remote") {
      void this.save({ backend: "remote" });
    }
  }

  /** The stored row, under what was typed and refused or still waits. */
  private merge(stored: VoiceSettings): void {
    const shown = this.values() as Record<string, unknown> | null;
    const typed = Object.fromEntries(Object.keys(this.errors()).map((key) => [key, shown?.[key]]));
    this.values.set({ ...stored, ...typed, ...this.queue.waiting<object>(KEY) } as VoiceSettingsValues);
  }

  private clear(keys: string[]): void {
    this.errors.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !keys.includes(key))));
  }
}
