/**
 * @module harness-voice/ui/helpers/format
 * @description Small texts of the section.
 */
import type { VoiceInstallState } from "../../shared/health";

/** Bytes as GB or MB, in powers of ten. */
export function formatBytes(bytes: number): string {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
}

/** Whether an install is still working. */
export function isInstalling(state: VoiceInstallState["state"] | undefined): boolean {
  return state === "downloading" || state === "verifying" || state === "extracting" || state === "authorizing";
}

/** 0 to 100, from the 0 to 1 of the installer. */
export function percent(progress: number | undefined): number {
  return Math.round(Math.max(0, Math.min(1, progress ?? 0)) * 100);
}

/** The value of a library control event, as a text. */
export function textOf(event: unknown): string {
  const value = event && typeof event === "object" && "value" in event ? (event as { value: unknown }).value : event;
  return value === null || value === undefined ? "" : String(value);
}

/**
 * @description The name of the language to recognise, in the language of the application
 * @param {string} language - the language of the settings; `auto` is the one of the application.
 * @param {string} application - language tag of the application.
 * @return {string} the name, such as `português`; empty when neither is known; the tag itself
 * when `Intl` refuses it.
 * @function languageName
 */
export function languageName(language: string, application: string): string {
  const [primary] = (language === "auto" ? application : language).split(/[-_]/);
  if (!primary) return "";
  try {
    return new Intl.DisplayNames(application.replaceAll("_", "-") || [], { type: "language" }).of(primary) ?? primary;
  } catch {
    return primary;
  }
}

/**
 * @description The sentence of a local engine that failed, from the message of the server
 * @param {string} message - `voice.engine.failed:<engine>:<detail>`, after anything else.
 * @param {function} translate - gives the text of a key in the language of the application.
 * @return {string | undefined} the sentence, or `undefined` when the message is another one.
 * @function engineFailure
 */
export function engineFailure(
  message: string,
  translate: (key: string, params?: object) => string
): string | undefined {
  const [, engine, detail] = /voice\.engine\.failed:(\w+):([\s\S]*)$/.exec(message) ?? [];
  return engine ? translate("voice.engine.failed", { engine: translate(`voice.badges.engine.${engine}`), detail }) : undefined;
}
