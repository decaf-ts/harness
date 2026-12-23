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
