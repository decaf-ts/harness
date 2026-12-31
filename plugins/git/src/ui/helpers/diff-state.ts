/**
 * @module harness-git/ui/helpers/diff-state
 * @description State of an embedded diff kept across its row leaving the virtual window.
 * @summary The windowed Changes panel destroys the row of an expanded file when it scrolls
 * away. The loaded patch, folds, comments, marks and comment drafts live here, keyed by file, so the
 * row comes back as it was left and reads no diff again while its reload key is unchanged.
 */
import { Injectable, signal, type WritableSignal } from "@angular/core";
import type { DiffFile, DiffRow } from "./diff-rows";

/** Lines revealed around an opened or revealed fold. */
export interface GitFoldReveal {
  readonly top: number;
  readonly bottom: number;
  readonly all: boolean;
}

/** Signals of one embedded diff, owned outside the component instance of its row. */
export interface GitDiffState {
  /** Reload key of the state; a different key empties it. */
  key: string;
  readonly patch: WritableSignal<readonly DiffFile[] | undefined>;
  readonly toggled: WritableSignal<ReadonlySet<string>>;
  readonly openFolds: WritableSignal<ReadonlyMap<string, readonly DiffRow[]>>;
  readonly failedFolds: WritableSignal<ReadonlySet<string>>;
  readonly uncapped: WritableSignal<ReadonlySet<string>>;
  readonly foldRows: WritableSignal<ReadonlyMap<string, readonly DiffRow[]>>;
  readonly foldReveals: WritableSignal<ReadonlyMap<string, GitFoldReveal>>;
  readonly commentLine: WritableSignal<string | null>;
  readonly commentRangeEnd: WritableSignal<string | null>;
  /** Key (`<side>:<number>`) of the first marked line, or `null` when nothing is marked. */
  readonly markAnchor: WritableSignal<string | null>;
  /** Key (`<side>:<number>`) of the last marked line on the anchor's side, or `null` for one line. */
  readonly markEnd: WritableSignal<string | null>;
  /** Text typed in the open line or range comment box. */
  readonly commentDraft: WritableSignal<string>;
}

/** Fresh, empty state for the diff read under `key`. */
export function createDiffState(key: string): GitDiffState {
  return {
    key,
    patch: signal<readonly DiffFile[] | undefined>(undefined),
    toggled: signal<ReadonlySet<string>>(new Set()),
    openFolds: signal<ReadonlyMap<string, readonly DiffRow[]>>(new Map()),
    failedFolds: signal<ReadonlySet<string>>(new Set()),
    uncapped: signal<ReadonlySet<string>>(new Set()),
    foldRows: signal<ReadonlyMap<string, readonly DiffRow[]>>(new Map()),
    foldReveals: signal<ReadonlyMap<string, GitFoldReveal>>(new Map()),
    commentLine: signal<string | null>(null),
    commentRangeEnd: signal<string | null>(null),
    markAnchor: signal<string | null>(null),
    markEnd: signal<string | null>(null),
    commentDraft: signal(""),
  };
}

/** Empties a state in place, so its signals keep their identities. */
export function resetDiffState(state: GitDiffState, key = state.key): void {
  state.key = key;
  state.patch.set(undefined);
  state.toggled.set(new Set());
  state.openFolds.set(new Map());
  state.failedFolds.set(new Set());
  state.uncapped.set(new Set());
  state.foldRows.set(new Map());
  state.foldReveals.set(new Map());
  state.commentLine.set(null);
  state.commentRangeEnd.set(null);
  state.markAnchor.set(null);
  state.markEnd.set(null);
  state.commentDraft.set("");
}

/**
 * @description Embedded diff states of one Changes panel
 * @class DcfHarnessGitDiffStateStore
 */
@Injectable()
export class DcfHarnessGitDiffStateStore {
  private readonly states = new Map<string, GitDiffState>();

  /** State of one file; a different reload key empties the known state in place. */
  state(path: string, key: string): GitDiffState {
    const known = this.states.get(path);
    if (!known) {
      const created = createDiffState(key);
      this.states.set(path, created);
      return created;
    }
    if (known.key !== key) resetDiffState(known, key);
    return known;
  }

  /**
   * Drops the kept state of one file, so its next mount reads and starts fresh. The state is
   * emptied in place, not removed, to keep the identity of the signals a mounted diff reads.
   */
  drop(path: string): void {
    const known = this.states.get(path);
    if (known) resetDiffState(known);
  }

  /** Drops every kept state of the panel, emptying each one in place. */
  clear(): void {
    for (const state of this.states.values()) resetDiffState(state);
  }
}
