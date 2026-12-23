/**
 * @module harness-chat/ui/helpers/confirm-rewind
 * @description The question the chat asks before it rolls a conversation back.
 */
import { InjectionToken } from "@angular/core";
import type { EnvironmentInjector } from "@angular/core";
import { presentModalConfirm } from "@decaf-ts/for-angular";

/** Longest piece of the reply quoted in the question. */
const PREVIEW_LENGTH = 200;

const FACTS = ["forkAt", "child", "source", "files"] as const;

/** The confirmation modal of the library; a spec provides its own. */
export const CHAT_CONFIRM_MODAL = new InjectionToken<typeof presentModalConfirm>("harness-chat.confirm-modal", {
  providedIn: "root",
  factory: () => presentModalConfirm,
});

/**
 * @description Ask one question in the confirmation modal of the library
 * @param {typeof presentModalConfirm} open - the modal, from {@link CHAT_CONFIRM_MODAL}.
 * @param {EnvironmentInjector} injector - injector the modal is created with.
 * @param {string} title - translated title.
 * @param {string} message - translated message, as HTML.
 * @return {Promise<boolean>} `true` only for the confirm button; cancel, Escape and closing give `false`.
 */
export async function confirmRewind(
  open: typeof presentModalConfirm,
  injector: EnvironmentInjector,
  title: string,
  message: string
): Promise<boolean> {
  const modal = await open(
    {
      title,
      message,
      translatable: false,
      icon: "ti-arrow-back-up",
      buttonColor: "error",
    } as unknown as Parameters<typeof presentModalConfirm>[0],
    undefined,
    injector
  );
  await modal.present();
  return (await modal.onDidDismiss()).role === "confirm";
}

/** The confirmation draws its message as HTML, so the text of a reply must not become markup. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

/**
 * @description HTML of the question asked before a rewind
 * @summary Says what the rewind does: what is kept, the session that continues it, what happens to the current
 * one, and that files are not restored. The start of the reply that stays last is quoted. A reply stopped before
 * the session stored it is lost, so the question says that and quotes nothing.
 * @param {(key: string) => string} translate - text of a translation key.
 * @param {string | null} reply - text of the reply, or `null` when the session never stored it.
 * @return {string} HTML with every text escaped.
 */
export function rewindQuestion(
  translate: (key: string) => string,
  reply: string | null
): string {
  const text = (key: string) => escapeHtml(translate(`rewind.confirm.${key}`));
  const facts = FACTS.map((fact) => {
    const value = fact === "forkAt" && reply === null ? "stopped" : "value";
    return `<li class="mt-1"><strong class="text-[var(--dcf-harness-fg)]">${text(`${fact}.label`)}:</strong> ${text(`${fact}.${value}`)}</li>`;
  });
  const letters = Array.from((reply ?? "").replace(/\s+/g, " ").trim());
  const start = letters.slice(0, PREVIEW_LENGTH).join("") + (letters.length > PREVIEW_LENGTH ? "…" : "");
  const quote = start
    ? `<blockquote class="mx-0 mt-3 mb-0 border-l-2 border-[var(--dcf-harness-color-border)] pl-3 wrap-anywhere">${escapeHtml(start)}</blockquote>`
    : "";
  return `<p class="m-0">${text("body")}</p><ul class="mt-2 mb-0 list-none p-0">${facts.join("")}</ul>${quote}`;
}
