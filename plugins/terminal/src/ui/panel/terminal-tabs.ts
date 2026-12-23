/**
 * @module harness-terminal/ui/panel/terminal-tabs
 * @description The terminal tabs of the right panel: keys, titles, limit, menu and badge.
 * @summary A user tab is keyed by its terminal id. A pinned terminal shown in the panel of another
 * session is keyed by an alias, `<id>@<panel>`, because the panel keeps one guest tab per key.
 * The state is per page load, like the panel's.
 */
import { signal } from "@angular/core";
import { updateRightPanelTabs } from "@harness/ui";
import type { RightPanelInstance, RightPanelTabAction, RightPanelTabContext } from "@harness/ui";
import {
  TerminalListing,
  closeTerminal,
} from "../transport/terminal-live.connection";
import type { TerminalLiveConnection } from "../transport/terminal-live.connection";
import { TERMINAL_LIVE_LIMITS, isBottomTerminal } from "../../shared/live";
import type { TerminalInfo, TerminalPinScope } from "../../shared/live";

/** Right panel entry id of the terminal. */
export const TERMINAL_PANEL_ID = "terminal.panel";

const KEYS = "harness.workspace.rightPanel.terminal.";

/** Hourglass shown on the tab of a terminal the agent waits on. */
const HOURGLASS = "\u231b";

/** The list of the session on screen; set by the panel service. */
export const terminalListing = signal<TerminalListing | null>(null);
/** Tabs opened by the person whose terminal the server has not listed yet. */
const opening = signal<ReadonlySet<string>>(new Set());
const restored = new Set<string>();
const titles = new Map<string, { owner: string; number: number; title: string }>();
let connection: TerminalLiveConnection | null = null;
let archived: (sessionId: string) => boolean = () => false;

/**
 * @description Gives the tab hooks what only the running application knows
 * @param {TerminalLiveConnection} live - connection of the panel.
 * @param {function(string): boolean} ended - whether a session was archived.
 * @returns {void}
 */
export function bindTerminalTabs(
  live: TerminalLiveConnection,
  ended: (sessionId: string) => boolean
): void {
  connection = live;
  archived = ended;
}

/** Terminal id behind a tab key. */
export function terminalIdOf(key: string): string {
  return key.split("@")[0];
}

/** Whether the key is that of a pinned terminal shown in another session's panel. */
export function isAliasKey(key: string | undefined): boolean {
  return !!key && key.includes("@");
}

/** Whether the terminal is one the agent opened. */
export function isAgentTerminal(id: string): boolean {
  return id.startsWith("agent-");
}

/** Whether the tab of this terminal was brought back after a reload. */
export function isRestoredTerminal(id: string): boolean {
  return restored.has(id);
}

/** Marks a terminal brought back, so its tab does not take the focus. */
export function restoreTerminal(id: string): void {
  restored.add(id);
}

const ownerOf = (info: TerminalInfo): string =>
  info.sessionId ?? `workspace:${info.workspaceId ?? ""}`;

/** Takes in a list of the server: ids it names are no longer opening. */
export function listedTerminals(listing: TerminalListing): void {
  terminalListing.set(listing);
  // A new conversation gets its id after its terminals: their numbers follow them.
  for (const terminal of listing.terminals) {
    const known = titles.get(terminal.id);
    if (known) known.owner = ownerOf(terminal);
  }
  const ids = new Set(listing.terminals.map((terminal) => terminal.id));
  if ([...opening()].some((id) => ids.has(id))) {
    opening.update((all) => new Set([...all].filter((id) => !ids.has(id))));
  }
}

/**
 * @description Title of a terminal: the shell name, with a number from the second on
 * @summary The number is the lowest free one of the session, and a terminal keeps it until closed.
 * An agent terminal keeps the title the agent gave it.
 * @param {TerminalInfo} info - the terminal as the server describes it.
 * @returns {string} the title.
 */
export function terminalTitle(info: TerminalInfo): string {
  if (info.kind === "agent") return info.title;
  const known = titles.get(info.id);
  if (known) return known.title;
  const owner = ownerOf(info);
  const taken = new Set(
    [...titles.values()].filter((other) => other.owner === owner).map((other) => other.number)
  );
  let number = 1;
  while (taken.has(number)) number++;
  const name = info.shellName || info.title;
  const title = number === 1 ? name : `${name} ${number}`;
  titles.set(info.id, { owner, number, title });
  return title;
}

/** Puts the title on the terminal's own tab; the one of the bottom part has none and takes no number. */
export function nameTerminalTab(info: TerminalInfo): void {
  if (isBottomTerminal(info.id)) return;
  const title = terminalTitle(info);
  updateRightPanelTabs({
    id: TERMINAL_PANEL_ID,
    map: (key) => (key === info.id ? { instance: { key, title } } : undefined),
  });
}

/** A new terminal tab; its title is the panel label until the shell is known. */
export function newTerminalInstance(): RightPanelInstance {
  const key =
    globalThis.crypto?.randomUUID?.() ?? `terminal-${Math.random().toString(36).slice(2)}`;
  opening.update((all) => new Set(all).add(key));
  return { key, title: "" };
}

/**
 * @description Why no further terminal may open in the session on screen
 * @summary Counts what the server counts: the session's own user terminals that still run, plus the
 * tabs just opened. The server refuses a further one with 409 in any case.
 * @param {readonly string[]} open - keys of the open terminal tabs, of every session.
 * @returns {string | null} translation key of the reason.
 */
export function terminalUnavailable(open: readonly string[]): string | null {
  const listing = terminalListing();
  const own = (listing?.terminals ?? []).filter(
    (terminal) =>
      terminal.kind === "user" &&
      !isBottomTerminal(terminal.id) &&
      terminal.state !== "exited" &&
      (terminal.sessionId ?? undefined) === listing?.sessionId &&
      (!!listing?.sessionId || (terminal.workspaceId ?? undefined) === listing?.workspaceId)
  );
  const starting = open.filter((key) => opening().has(key));
  const limit = listing?.limit ?? TERMINAL_LIVE_LIMITS.maxPerSession;
  return own.length + starting.length >= limit ? `${KEYS}limit` : null;
}

const infoOf = (key: string | undefined): TerminalInfo | undefined =>
  key === undefined
    ? undefined
    : terminalListing()?.terminals.find((terminal) => terminal.id === terminalIdOf(key));

/** Hourglass while the agent waits on the tab's terminal. */
export function terminalBadge(key?: string): string | null {
  return infoOf(key)?.waiting ? HOURGLASS : null;
}

/** Pin entries of a tab's menu; none for a terminal of the agent. */
export function terminalTabActions(key: string | undefined): readonly RightPanelTabAction[] {
  if (key === undefined || isAgentTerminal(key)) return [];
  const pin = (id: string, labelKey: string, scope: TerminalPinScope | null): RightPanelTabAction => ({
    id,
    labelKey: `${KEYS}${labelKey}`,
    run: () => {
      // The list the server sends next is the truth; a refused pin changes nothing.
      void connection?.transport
        .pin(connection.client, terminalIdOf(key), scope)
        .catch(() => undefined);
    },
  });
  return infoOf(key)?.pinned
    ? [pin("terminal-unpin", "unpin", null)]
    : [
        pin("terminal-pin-workspace", "pinWorkspace", "workspace"),
        pin("terminal-pin-global", "pinGlobal", "global"),
      ];
}

/**
 * @description Ends the terminal of a tab the person closed
 * @summary Also ends a terminal of the agent. A pinned terminal of another session survives the
 * archive of the session that only showed it, not the closing of its tab there.
 * @param {string | undefined} key - tab key.
 * @param {RightPanelTabContext} context - what the tab belonged to.
 * @returns {void}
 */
export function terminalTabClosed(key: string | undefined, context: RightPanelTabContext): void {
  if (key === undefined) return;
  if (isAliasKey(key) && context.sessionId && archived(context.sessionId)) return;
  const id = terminalIdOf(key);
  closeTerminal(id);
  titles.delete(id);
  restored.delete(id);
  opening.update((all) => new Set([...all].filter((other) => other !== id)));
}

/** Forgets every tab; for tests. */
export function resetTerminalTabs(): void {
  terminalListing.set(null);
  opening.set(new Set());
  restored.clear();
  titles.clear();
  connection = null;
  archived = () => false;
}
