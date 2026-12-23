import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import type { VoiceGpuVariant, WhisperModelId } from "../catalog.js";
import { VOICE_SETTINGS_TABLE } from "../constants/tables.js";

/** Speech recognition engines; `auto` takes the first usable one. */
export type VoiceBackend = "auto" | "browser" | "whisper" | "parakeet" | "native" | "remote";

/**
 * Transcription languages. `auto` lets the model detect the language. `pt` is never given to
 * `@decaf-ts/for-os`, which refuses it.
 */
export type VoiceLanguage = "auto" | "en" | "de" | "fr" | "es" | "it" | "nl" | "pl" | "pt";

/** Fixed singleton id of the settings row. */
export const VOICE_SETTINGS_ID = "voice";

/** Upper bound of a recording, in seconds. */
export const VOICE_MAX_SECONDS_LIMIT = 600;
/** Longest recording `@decaf-ts/for-os` takes, in seconds: the old recording routes stop there. */
export const VOICE_FOR_OS_MAX_SECONDS = 29;
/** Lower bound of a recording, in seconds. */
export const VOICE_MIN_SECONDS_LIMIT = 2;

/** Keyboard key that starts and ends a recording, as a `KeyboardEvent.code` name. */
export type VoiceShortcutCode = string;

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_VOICE_SETTINGS = {
  id: VOICE_SETTINGS_ID,
  // The settings page shows the state of the plugin in this field: a stored `false` would hide behind a switch that is on.
  enabled: true,
  backend: "auto" as VoiceBackend,
  language: "auto" as VoiceLanguage,
  endpoint: "",
  model: "whisper-1",
  credential: "",
  device: "",
  keywords: "",
  maxRecordingSeconds: 120,
  whisperModel: "" as "" | WhisperModelId,
  silenceSeconds: 1.5,
  noiseGate: 0.01,
  gpuEnabled: false,
  gpuVariant: "" as "" | VoiceGpuVariant,
  gain: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: true,
  normalize: true,
  shortcut: "F8" satisfies VoiceShortcutCode,
};

/**
 * The stored row and the form of the settings page at once.
 * `decaf.plugin.settings` of package.json repeats the `@panel`, for when the plugin is off.
 *
 * The `endpoint`, `model` and `credential` fields only take effect with `backend: "remote"` or `auto`;
 * the form engine has no value-conditional visibility, so their labels say so.
 * A raw `credential` value is moved to the encrypted secret store on save and the row keeps
 * only its `${credential:NAME}` reference.
 */
@table(VOICE_SETTINGS_TABLE)
@panel({
  id: "voice.settings",
  slot: "sidebar",
  title: "voice.settings.title",
  description: "voice.settings.description",
  order: 210,
})
@uimodel("ngx-decaf-crud-form")
@model()
export class VoiceSettings extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description = "Settings of the voice dictation plugin.";

  constructor(data?: ModelArg<VoiceSettings>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_VOICE_SETTINGS);
  }

  @pk()
  @hidden()
  @uielement("ngx-decaf-harness-settings-item", { label: "voice.settings.id" })
  id!: string;

  /** Whether dictation is available; off, the mic button and the shortcut do nothing. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.enabled",
    switcher: true,
  })
  enabled!: boolean;

  /** Which engine turns speech into text; `auto` takes the first usable one. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.backend",
    type: "select",
    startEmpty: false,
    options: () => voiceBackendOptions(),
  })
  backend!: VoiceBackend;

  /** Language hint of the transcription; `auto` detects it. The light model of for-os has no Portuguese. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.language",
    helperText: "voice.settings.languageHelp",
    type: "select",
    startEmpty: false,
    options: () => voiceLanguageOptions(),
  })
  language!: VoiceLanguage;

  /** OpenAI-compatible transcription endpoint; remote only, for example `http://localhost:8080`. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.endpoint",
    type: "text",
  })
  endpoint!: string;

  /** Remote transcription model name; remote only. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.model",
    type: "text",
  })
  model!: string;

  /**
   * Reference of the stored key, or empty for none. A raw key typed here is stored in the
   * encrypted secret store on save; no answer of the server carries the key. Remote only.
   */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.credential",
    type: "text",
  })
  credential!: string;

  /** Microphone input of the capture backend; empty is the default one. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.device",
    helperText: "voice.settings.deviceHelp",
    type: "text",
  })
  device!: string;

  /** Words that help recognition, separated by commas. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.keywords",
    type: "text",
  })
  keywords!: string;

  /** Recording cap in seconds, 2 to 600. */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.maxRecordingSeconds",
    type: "number",
  })
  maxRecordingSeconds!: number;

  /** Keyboard key that starts and ends a recording (F1-F24, a letter, a digit, Space, Enter or Tab). */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.shortcut",
    helperText: "voice.settings.shortcutHelp",
    type: "text",
  })
  shortcut!: VoiceShortcutCode;

  /** Active Whisper model; empty is none. */
  @prop()
  whisperModel!: "" | WhisperModelId;

  /** Silence that ends a recording, in seconds, 0 to 30; 0 never ends it. */
  @prop()
  silenceSeconds!: number;

  /** Loudness, 0 to 0.5, under which sound is silence. */
  @prop()
  noiseGate!: number;

  /** Whether Whisper uses the graphics card. */
  @prop()
  gpuEnabled!: boolean;

  /** Driver of the installed graphics pack; empty is none. */
  @prop()
  gpuVariant!: "" | VoiceGpuVariant;

  /** Volume of the microphone, 0.25 to 4. */
  @prop()
  gain!: number;

  /** Echo cancellation of the browser capture. */
  @prop()
  echoCancellation!: boolean;

  /** Noise suppression of the browser capture. */
  @prop()
  noiseSuppression!: boolean;

  /** Automatic gain of the browser capture. */
  @prop()
  autoGainControl!: boolean;

  /** Whether the captured audio is normalized. */
  @prop()
  normalize!: boolean;
}

/** Static options of the backend select; the values are stable identifiers, not translations. */
export function voiceBackendOptions(): { value: VoiceBackend; text: string }[] {
  return [
    { value: "auto", text: "voice.settings.backendAuto" },
    { value: "browser", text: "voice.settings.backendBrowser" },
    { value: "whisper", text: "voice.settings.backendWhisper" },
    { value: "parakeet", text: "voice.settings.backendParakeet" },
    { value: "native", text: "voice.settings.backendNative" },
    { value: "remote", text: "voice.settings.backendRemote" },
  ];
}

/** Static options of the language select; `auto` first, and first is also the default. */
export function voiceLanguageOptions(): { value: VoiceLanguage; text: string }[] {
  return [
    { value: "auto", text: "voice.settings.languageAuto" },
    { value: "en", text: "en" },
    { value: "de", text: "de" },
    { value: "fr", text: "fr" },
    { value: "es", text: "es" },
    { value: "it", text: "it" },
    { value: "nl", text: "nl" },
    { value: "pl", text: "pl" },
    { value: "pt", text: "pt" },
  ];
}

/** Phase of the dictation service, as the mic button and the status route report it. */
export type VoicePhase = "idle" | "preparing" | "recording" | "transcribing";

/** An engine that can turn speech into text; `browser` never sends the audio to the server. */
export type VoiceEngineId = Exclude<VoiceBackend, "auto">;

/** Whether one engine can be used now, and why not. */
export interface VoiceEngineState {
  readonly id: VoiceEngineId;
  readonly usable: boolean;
  /** Translation key of what is missing; absent when usable. */
  readonly reason?: string;
}

/** What `GET /voice/status` answers; never a key, a transcript or audio. */
export interface VoiceStatusView {
  /** Stored `enabled` of the settings row. */
  readonly enabled: boolean;
  /** Configured recognition backend. */
  readonly backend: VoiceBackend;
  /** The engine a dictation would use now. */
  readonly resolved: VoiceEngineId;
  /** Each engine, usable or not. */
  readonly engines: readonly VoiceEngineState[];
  /** Limits of one recording. */
  readonly limits: {
    readonly maxRecordingSeconds: number;
    readonly silenceSeconds: number;
    readonly noiseGate: number;
  };
  /** Keyboard key that starts and ends a recording, as a `KeyboardEvent.code` name. */
  readonly shortcut: string;
  /** Phase of the dictation service. */
  readonly phase: VoicePhase;
  /** Whether the recording engine of this machine could be loaded (`@decaf-ts/for-os` present). */
  readonly engineAvailable: boolean;
  /** Why the engine is unavailable, or the diagnostic of the last failure; absent when fine. */
  readonly detail?: string;
  /** The running recording, or `null`. */
  readonly recording: { readonly startedAt: number; readonly maxSeconds: number } | null;
  /** Whether a recording ended by the limit and still holds its text for the next stop. */
  readonly hasPendingText: boolean;
  /**
   * Id of the live recording, or of the pending text of one that ended by the cap; `null`
   * when nothing is recorded and no text waits. A stop that names another id refuses.
   */
  readonly recordingId: string | null;
}
