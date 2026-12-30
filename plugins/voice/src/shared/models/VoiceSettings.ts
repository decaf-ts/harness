import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { hidden, uielement, uimodel } from "@decaf-ts/ui-decorators";
import type { VoiceGpuVariant, WhisperModelId } from "../catalog.js";
import { VOICE_SETTINGS_TABLE } from "../constants/tables.js";

/** Speech recognition engines the user chooses from; `browser` also stands in for one that cannot be used. */
export type VoiceBackend = "browser" | "whisper" | "parakeet" | "native" | "remote";

/**
 * Transcription languages. `auto` lets the model detect the language. `pt` is never given to
 * `@decaf-ts/for-os`, which refuses it.
 */
export type VoiceLanguage = "auto" | "en" | "de" | "fr" | "es" | "it" | "nl" | "pl" | "pt";

/** Languages `@decaf-ts/for-os` recognises; it refuses every other one. */
export const VOICE_FOR_OS_LANGUAGES: readonly string[] = ["en", "de", "fr", "es", "it", "nl", "pl"];

/** Fixed singleton id of the settings row. */
export const VOICE_SETTINGS_ID = "voice";

/** Longest recording, in seconds: the recorder ends it and the server takes no more. */
export const VOICE_MAX_SECONDS_LIMIT = 600;
/** The same in bytes of 16 kHz mono PCM16: the limit of the body of a transcription. */
export const VOICE_MAX_RECORDING_BYTES = VOICE_MAX_SECONDS_LIMIT * 16_000 * 2;
/** Longest piece `@decaf-ts/for-os` takes, in seconds: its limit of 30, minus 1. */
export const VOICE_FOR_OS_MAX_SECONDS = 30 - 1;

/** Keyboard key that starts and ends a recording, as a `KeyboardEvent.code` name. */
export type VoiceShortcutCode = string;

/** How the shortcut key works: `toggle` a press starts and the next stops; `hold` records while held. */
export type VoiceShortcutMode = "toggle" | "hold";

/** How the movable microphone of the desktop app is shown. */
export type VoiceDesktopDisplay = "floating" | "docked";

/** Default of every field, with the fixed id of the only row. */
export const DEFAULT_VOICE_SETTINGS = {
  id: VOICE_SETTINGS_ID,
  // The settings page shows the state of the plugin in this field: a stored `false` would hide behind a switch that is on.
  enabled: true,
  backend: "native" as VoiceBackend,
  language: "auto" as VoiceLanguage,
  endpoint: "",
  model: "whisper-1",
  credential: "",
  device: "",
  keywords: "",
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
  shortcutMode: "toggle" as VoiceShortcutMode,
  desktopDisplay: "floating" as VoiceDesktopDisplay,
  desktopOpacity: 0.9,
  desktopAlwaysOnTop: true,
  desktopX: null as number | null,
  desktopY: null as number | null,
};

/**
 * The stored row; the settings section of the screen is a layout (`ui/layout`).
 *
 * The `endpoint`, `model` and `credential` fields only take effect with `backend: "remote"`;
 * the section shows them only with `remote`.
 * A raw `credential` value is moved to the encrypted secret store on save and the row keeps
 * only its `${credential:NAME}` reference.
 */
@table(VOICE_SETTINGS_TABLE)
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

  /** Which engine turns speech into text; the browser takes its place while it cannot be used. */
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

  /** Name of the microphone as the browser gives it; empty is the default one. */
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

  /** Keyboard key that starts and ends a recording (F1-F24, a letter, a digit, Space, Enter or Tab). */
  @required()
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.shortcut",
    helperText: "voice.settings.shortcutHelp",
    type: "text",
  })
  shortcut!: VoiceShortcutCode;

  /** Way of the shortcut key: press to start and press to stop, or hold to talk. */
  @prop()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "voice.settings.shortcutMode",
    type: "select",
    startEmpty: false,
    options: () => voiceShortcutModeOptions(),
  })
  shortcutMode!: VoiceShortcutMode;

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

  /** Desktop orb display: floating on the screen or docked while active. */
  @prop()
  desktopDisplay!: VoiceDesktopDisplay;

  /** Opacity of the desktop orb, from 0.2 to 1. */
  @prop()
  desktopOpacity!: number;

  /** Whether the desktop orb stays above other windows. */
  @prop()
  desktopAlwaysOnTop!: boolean;

  /** Stored horizontal place of the desktop orb in logical pixels; `null` is the default place. */
  @prop()
  desktopX!: number | null;

  /** Stored vertical place of the desktop orb in logical pixels; `null` is the default place. */
  @prop()
  desktopY!: number | null;
}

/**
 * Static options of the backend select; the values are stable identifiers, not translations.
 * In the desktop app the browser engine is hidden: WebKitGTK has no speech recognition.
 * @param {{ desktop?: boolean }} [options] - `desktop` leaves the browser engine out.
 * @return {{ value: VoiceBackend; text: string }[]} the engines to offer.
 */
export function voiceBackendOptions(options: { desktop?: boolean } = {}): { value: VoiceBackend; text: string }[] {
  return [
    { value: "native", text: "voice.settings.backendNative" },
    ...(options.desktop ? [] : [{ value: "browser" as const, text: "voice.settings.backendBrowser" }]),
    { value: "whisper", text: "voice.settings.backendWhisper" },
    { value: "parakeet", text: "voice.settings.backendParakeet" },
    { value: "remote", text: "voice.settings.backendRemote" },
  ];
}

/** Static options of the shortcut way; `toggle` first, and first is also the default. */
export function voiceShortcutModeOptions(): { value: VoiceShortcutMode; text: string }[] {
  return [
    { value: "toggle", text: "voice.shortcut.toggle" },
    { value: "hold", text: "voice.shortcut.hold" },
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

/** An engine that can turn speech into text; `browser` never sends the audio to the server. */
export type VoiceEngineId = VoiceBackend;

/**
 * Longest piece, in seconds, of each engine that cannot take a whole recording; the server cuts a
 * recording for these. An engine that is not here receives it whole.
 */
export const VOICE_PIECE_SECONDS: Readonly<Partial<Record<VoiceEngineId, number>>> = {
  native: VOICE_FOR_OS_MAX_SECONDS,
  parakeet: 20,
};

/** The engines that take the recording of the microphone of the browser from the server. */
const RECORDED: readonly VoiceEngineId[] = ["native", "whisper", "parakeet", "remote"];

/**
 * The engines each option applies to, for the badges of the screen. An option that is not here is
 * used by every engine.
 */
export const VOICE_OPTION_ENGINES: Readonly<Record<string, readonly VoiceEngineId[]>> = {
  device: RECORDED,
  gain: RECORDED,
  echoCancellation: RECORDED,
  noiseSuppression: RECORDED,
  autoGainControl: RECORDED,
  normalize: RECORDED,
  noiseGate: RECORDED,
  keywords: ["native"],
  language: ["native", "browser", "whisper", "remote"],
};

/** Which cards and which health rows of the settings an engine has. */
export interface VoiceEngineCards {
  /** The card of the models of the engine. */
  readonly models: boolean;
  /** The card of the graphics acceleration; drawn only on a machine with a card. */
  readonly gpu: boolean;
  /** Ids of the health rows the engine needs; none is an engine with nothing to install. */
  readonly health: readonly string[];
}

/** The cards and health rows of each engine. */
export const VOICE_ENGINE_CARDS: Readonly<Record<VoiceEngineId, VoiceEngineCards>> = {
  native: { models: false, gpu: false, health: ["for-os", "ffmpeg"] },
  browser: { models: false, gpu: false, health: [] },
  whisper: { models: true, gpu: true, health: ["whisper-engine", "model", "gpu"] },
  parakeet: { models: true, gpu: false, health: ["parakeet-engine", "model"] },
  remote: { models: false, gpu: false, health: [] },
};

/** The languages of each engine that does not know them all; an engine that is not here takes any. */
export const VOICE_ENGINE_LANGUAGES: Readonly<Partial<Record<VoiceEngineId, readonly string[]>>> = {
  native: VOICE_FOR_OS_LANGUAGES,
};

/**
 * @description The language an engine does not know
 * @param {VoiceEngineId} engine - the chosen engine.
 * @param {string} [tag] - language tag to recognise, such as `pt-BR`.
 * @return {string | undefined} its primary subtag, or `undefined` when the engine takes it or there is none.
 * @function voiceUnknownLanguage
 */
export function voiceUnknownLanguage(engine: VoiceEngineId, tag?: string): string | undefined {
  const known = VOICE_ENGINE_LANGUAGES[engine];
  const language = tag?.split(/[-_]/)[0]!.toLowerCase();
  return known && language && !known.includes(language) ? language : undefined;
}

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
  /** The engine a dictation would use now: the chosen one, or `browser`. */
  readonly resolved: VoiceEngineId;
  /** Translation key of why `browser` takes the place of the chosen engine; absent when it does not. */
  readonly fallback?: string;
  /** Each engine, usable or not. */
  readonly engines: readonly VoiceEngineState[];
  /** Limits of one recording. */
  readonly limits: {
    readonly silenceSeconds: number;
    readonly noiseGate: number;
  };
  /** Keyboard key that starts and ends a recording, as a `KeyboardEvent.code` name. */
  readonly shortcut: string;
  /** Way of that key. */
  readonly shortcutMode: VoiceShortcutMode;
}
