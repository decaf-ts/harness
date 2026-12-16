/**
 * Pure menu-reduction core for composer triggers (`/` commands and `@`
 * references).
 *
 * One group per source; generations gate stale settlements; empty ready groups
 * auto-close the menu. Stale or no-op events return the same state reference so
 * signal/store subscribers can skip work. No Angular, DOM, or framework
 * imports.
 */
import type {
  ComposerTriggerChar,
  ComposerTriggerHit,
} from "./composer-trigger";

/** One candidate row in the trigger menu. Pure display data. */
export interface ComposerTriggerCandidate {
  /** Identity and primary search key. */
  name: string;
  /** Display title; falls back to {@link name}. */
  label?: string;
  /** Secondary description rendered right-aligned. */
  description?: string;
  /** Optional trailing hint (e.g. args usage). */
  hint?: string;
  /** Optional visual section heading shared by adjacent rows. */
  section?: string;
  /** Opaque payload handed back on pick. */
  value?: string;
  /** Row offers a drill action (directory descent) in addition to settling pick. */
  drill?: boolean;
}

/**
 * One source group in the trigger menu.
 *
 * @interface ComposerTriggerMenuGroup
 * @property {string} source - source name (unique per trigger).
 * @property {string} [title] - optional group title override.
 * @property {string} status - whether the group has settled with candidates.
 * @property {Array} items - candidates in display order.
 */
export interface ComposerTriggerMenuGroup {
  /** Source name (unique per trigger). */
  source: string;
  /** Optional group title override. */
  title?: string;
  /** Whether the group has settled with candidates. */
  status: "pending" | "ready";
  // Candidates in display order.
  items: readonly ComposerTriggerCandidate[];
}

/** Highlight position; `source` + candidate `index`. */
export interface ComposerTriggerHighlight {
  source: string;
  index: number;
}

/** Full trigger menu state. */
export interface ComposerTriggerMenuState {
  open: boolean;
  trigger: ComposerTriggerChar | null;
  query: string;
  /** Monotonic per-open generation; stale settlements are dropped. */
  generation: number;
  groups: readonly ComposerTriggerMenuGroup[];
  highlight: ComposerTriggerHighlight | null;
}

/** A source descriptor used to seed a fresh menu roster. */
export interface ComposerTriggerSourceRef {
  name: string;
  title?: string;
}

/** Closed rest state with generation 0. */
export const COMPOSER_TRIGGER_MENU_CLOSED: ComposerTriggerMenuState = {
  open: false,
  trigger: null,
  query: "",
  generation: 0,
  groups: [],
  highlight: null,
};

function close(state: ComposerTriggerMenuState): ComposerTriggerMenuState {
  if (
    !state.open &&
    state.trigger === null &&
    state.groups.length === 0 &&
    state.highlight === null
  ) {
    return state;
  }
  return {
    open: false,
    trigger: null,
    query: state.query,
    generation: state.generation,
    groups: [],
    highlight: null,
  };
}

function positions(
  groups: readonly ComposerTriggerMenuGroup[]
): ComposerTriggerHighlight[] {
  const out: ComposerTriggerHighlight[] = [];
  for (const group of groups) {
    if (group.status !== "ready") continue;
    for (let index = 0; index < group.items.length; index += 1) {
      out.push({ source: group.source, index });
    }
  }
  return out;
}

function firstHighlight(
  groups: readonly ComposerTriggerMenuGroup[]
): ComposerTriggerHighlight | null {
  for (const group of groups) {
    if (group.status === "pending") return null;
    if (group.items.length > 0) return { source: group.source, index: 0 };
  }
  return null;
}

function validHighlight(
  highlight: ComposerTriggerHighlight | null,
  groups: readonly ComposerTriggerMenuGroup[]
): ComposerTriggerHighlight | null {
  if (!highlight) return null;
  const group = groups.find((entry) => entry.source === highlight.source);
  if (
    !group ||
    group.status !== "ready" ||
    highlight.index >= group.items.length
  ) {
    return null;
  }
  return highlight;
}

function settledHighlight(
  highlight: ComposerTriggerHighlight | null,
  groups: readonly ComposerTriggerMenuGroup[]
): ComposerTriggerHighlight | null {
  const valid = validHighlight(highlight, groups);
  if (valid) return valid;
  if (
    highlight &&
    groups.some(
      (group) => group.source === highlight.source && group.status === "pending"
    )
  ) {
    return highlight;
  }
  return firstHighlight(groups);
}

function allReadyEmpty(groups: readonly ComposerTriggerMenuGroup[]): boolean {
  return groups.every(
    (group) => group.status === "ready" && group.items.length === 0
  );
}

/**
 * Open a fresh menu generation over the supplied source roster.
 *
 * @param trigger - Active trigger character.
 * @param query - Text between the trigger and the caret.
 * @param sources - Sources bound to the trigger, in menu order.
 * @returns State with pending groups and no highlight.
 */
export function openComposerTriggerMenu(
  trigger: ComposerTriggerChar,
  query: string,
  sources: readonly ComposerTriggerSourceRef[]
): ComposerTriggerMenuState {
  return {
    open: true,
    trigger,
    query,
    generation: 1,
    groups: sources.map((source) => ({
      source: source.name,
      ...(source.title !== undefined ? { title: source.title } : {}),
      status: "pending",
      items: [],
    })),
    highlight: null,
  };
}

/**
 * Refine an open menu for a new query, keeping current rows on screen while the
 * new fetch settles (stale-while-revalidate).
 *
 * @param state - Current menu state.
 * @param hit - New trigger hit; `null` closes the menu.
 * @returns Next state.
 */
export function refineComposerTriggerMenu(
  state: ComposerTriggerMenuState,
  hit: ComposerTriggerHit | null
): ComposerTriggerMenuState {
  if (hit === null) return close(state);
  return {
    open: true,
    trigger: hit.trigger,
    query: hit.query,
    generation: state.generation + 1,
    groups: state.groups.map((group) => ({ ...group, status: "pending" })),
    highlight: state.highlight,
  };
}

/**
 * Settle one source group for the current generation.
 *
 * @param state - Current menu state.
 * @param generation - Generation the settlement belongs to.
 * @param source - Source name.
 * @param items - Resolved candidates.
 * @returns Next state; the same reference when the event is stale.
 */
export function settleComposerTriggerGroup(
  state: ComposerTriggerMenuState,
  generation: number,
  source: string,
  items: readonly ComposerTriggerCandidate[]
): ComposerTriggerMenuState {
  if (!state.open || generation !== state.generation) return state;
  const index = state.groups.findIndex((group) => group.source === source);
  if (index < 0) return state;
  const groups = state.groups.map((group, position) =>
    position === index
      ? { ...group, status: "ready" as const, items: [...items] }
      : group
  );
  if (allReadyEmpty(groups)) return close(state);
  return {
    ...state,
    groups,
    highlight: settledHighlight(state.highlight, groups),
  };
}

/**
 * Drop a source group that failed to resolve. Empty/failed menus auto-close.
 *
 * @param state - Current menu state.
 * @param generation - Generation the failure belongs to.
 * @param source - Source name.
 * @returns Next state; the same reference when the event is stale.
 */
export function failComposerTriggerGroup(
  state: ComposerTriggerMenuState,
  generation: number,
  source: string
): ComposerTriggerMenuState {
  if (!state.open || generation !== state.generation) return state;
  if (!state.groups.some((group) => group.source === source)) return state;
  const groups = state.groups.filter((group) => group.source !== source);
  if (groups.length === 0 || allReadyEmpty(groups)) return close(state);
  return {
    ...state,
    groups,
    highlight: settledHighlight(state.highlight, groups),
  };
}

/**
 * Move the highlight across ready candidates, wrapping at the ends.
 *
 * @param state - Current menu state.
 * @param direction - `1` down / `-1` up.
 * @returns Next state; the same reference when nothing moves.
 */
export function moveComposerTriggerHighlight(
  state: ComposerTriggerMenuState,
  direction: 1 | -1
): ComposerTriggerMenuState {
  if (!state.open) return state;
  const list = positions(state.groups);
  if (list.length === 0) return state;
  const current = state.highlight;
  const at = current
    ? list.findIndex(
        (entry) =>
          entry.source === current.source && entry.index === current.index
      )
    : -1;
  const nextIndex =
    at < 0
      ? direction === 1
        ? 0
        : list.length - 1
      : (at + direction + list.length) % list.length;
  const next = list[nextIndex];
  if (!next) return state;
  if (
    current &&
    next.source === current.source &&
    next.index === current.index
  ) {
    return state;
  }
  return { ...state, highlight: next };
}

/**
 * Park the highlight on one ready candidate.
 *
 * @param state - Current menu state.
 * @param source - Source name.
 * @param index - Candidate index.
 * @returns Next state; the same reference when the target is invalid or already active.
 */
export function setComposerTriggerHighlight(
  state: ComposerTriggerMenuState,
  source: string,
  index: number
): ComposerTriggerMenuState {
  if (!state.open) return state;
  const target = validHighlight({ source, index }, state.groups);
  if (!target) return state;
  const current = state.highlight;
  if (
    current &&
    current.source === target.source &&
    current.index === target.index
  ) {
    return state;
  }
  return { ...state, highlight: target };
}

/** Close the trigger menu. */
export function closeComposerTriggerMenu(
  state: ComposerTriggerMenuState
): ComposerTriggerMenuState {
  return close(state);
}

/**
 * Flatten ready candidates into `(source, index)` positions in group order.
 *
 * @param {Object} state - current menu state.
 * @return {Array} flattened highlight positions.
 */
export function composerTriggerPositions(
  state: ComposerTriggerMenuState
): readonly ComposerTriggerHighlight[] {
  return positions(state.groups);
}

/** The active candidate, or `null` when there is no valid highlight. */
export function composerTriggerActiveCandidate(
  state: ComposerTriggerMenuState
): {
  source: string;
  index: number;
  candidate: ComposerTriggerCandidate;
} | null {
  const highlight = validHighlight(state.highlight, state.groups);
  if (!highlight) return null;
  const group = state.groups.find((entry) => entry.source === highlight.source);
  const candidate = group?.items[highlight.index];
  if (!candidate) return null;
  return { source: highlight.source, index: highlight.index, candidate };
}

/**
 * Exact-name lookup inside one ready group.
 *
 * @param state - Current menu state.
 * @param source - Source name.
 * @param name - Candidate name.
 * @returns The candidate, or `null` when the group is absent, pending, or has no match.
 */
export function exactComposerTriggerMatch(
  state: ComposerTriggerMenuState,
  source: string,
  name: string
): ComposerTriggerCandidate | null {
  const group = state.groups.find((entry) => entry.source === source);
  if (!group || group.status !== "ready") return null;
  return group.items.find((candidate) => candidate.name === name) ?? null;
}

/** Whether the menu is open with at least one highlightable candidate. */
export function isComposerTriggerMenuOpen(
  state: ComposerTriggerMenuState
): boolean {
  return state.open && positions(state.groups).length > 0;
}
