/**
 * @module harness-browser/ui/transport/browser-pick-chat
 * @description The composer that receives picked page elements. The application provides it.
 */
import { InjectionToken } from "@angular/core";
import type { IBrowserPickList, IBrowserPickRow } from "../helpers/inspect-picks.js";

/** The one chip of picked elements a conversation's composer holds. */
export interface IBrowserPickReference {
  /** Chip label, already translated. */
  readonly label: string;
  /** Block appended to the sent message. */
  readonly text: string;
  /** Rows of the chip list. */
  readonly rows: readonly IBrowserPickRow[];
  /** The list itself, read back on the next pick. */
  readonly data: IBrowserPickList;
  /** Drops the pick of one row. */
  removeRow(index: number): void;
}

/** Store of the composer references, keyed by conversation (`""` before the first message). */
export interface IBrowserPickChat {
  /** The reference of the conversation, if its composer holds one. */
  readReference(sessionId: string): { readonly data?: unknown } | undefined;
  /** Writes the reference; `null` removes it. */
  writeReference(sessionId: string, reference: IBrowserPickReference | null): void;
}

/**
 * @description Composer of the picked elements; without a provider the panel says so.
 * @const BROWSER_PICK_CHAT
 */
export const BROWSER_PICK_CHAT = new InjectionToken<IBrowserPickChat>("BROWSER_PICK_CHAT");
