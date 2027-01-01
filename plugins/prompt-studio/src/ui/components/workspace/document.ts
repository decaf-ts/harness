/**
 * @module harness-prompt-studio/ui/components/workspace/document
 * @description Pure helpers of the Prompt Studio workspace draft: the draft shape, the queued patch
 * and the pending changes of one prompt document.
 * @summary The draft owns the whole document (messages, texts and variables) beside the params,
 * provider/model and notes; these helpers copy it, build the PATCH body from it and tell whether it
 * still holds changes the server has not confirmed (document parts, notes, provider/model and
 * params included).
 */
import type {
  PromptStudioMessage,
  PromptStudioPromptView,
} from "../../../shared/contracts";
import { setOwnProperty } from "../../../shared/own";

/** Local draft of one prompt, keyed by prompt id. */
export interface IPromptDraft {
  /** Last prompt view answered by the server. */
  view: PromptStudioPromptView;
  /** Latest revision known for the prompt. */
  revision: number;
  /** Local messages; the editor's structure edits land here and autosave from here. */
  messages: PromptStudioMessage[];
  /** Local text by variant id, including variants not yet confirmed by the server. */
  texts: Record<string, string>;
  /** Local prompt variables. */
  variables: Record<string, string>;
  /** Last messages confirmed by the server. */
  savedMessages: PromptStudioMessage[];
  /** Last texts by variant id confirmed by the server. */
  savedTexts: Record<string, string>;
  /** Last prompt variables confirmed by the server. */
  savedVariables: Record<string, string>;
  /** Draft parameters: the stored ones with the local edits merged. */
  params: Record<string, unknown>;
  /** Parameter keys edited locally since the last save that carried them. */
  dirtyParams: Set<string>;
  /** Draft provider. */
  provider: string;
  /** Draft model. */
  model: string;
  /** Whether the provider/model pair changed locally and is not saved yet. */
  dirtyModel: boolean;
  /** Draft notes. */
  notes: string;
  /** Whether the notes changed locally and are not saved yet. */
  dirtyNotes: boolean;
}

/** Pending patch of one prompt's save queue. */
export interface IQueuedPatch {
  /**
   * Fields of the PATCH body, without the revision. Empty for a document save, whose document
   * fields are built from the current draft when the request is sent.
   */
  patch: Record<string, unknown>;
  /** Whether the patch saves the whole document, built from the current draft when sent. */
  document?: boolean;
  /** Whether the patch carries a structural edit (messages), retried once after a stale 409. */
  structural?: boolean;
}

/** Per-prompt save queue: one PATCH in flight, patches queued meanwhile merged. */
export interface IPatchQueue {
  queued: IQueuedPatch | null;
  waiters: Array<(ok: boolean) => void>;
  running: boolean;
}

/** What a PATCH carried when it was sent, to clear only the edits it confirms. */
export interface ISentPatch {
  readonly texts?: Record<string, string>;
  readonly messages?: PromptStudioMessage[];
  readonly variables?: Record<string, string>;
  readonly params?: Record<string, unknown>;
  readonly provider?: string;
  readonly model?: string;
  readonly notes?: string;
}

/** Pending local fields not yet sent or confirmed, ready to be queued or sent on leave. */
export interface IPendingChange {
  /** Fields of the PATCH body other than the document parts. */
  readonly patch: Record<string, unknown>;
  /** Whether the document parts (messages, texts, variables) differ from the stored ones. */
  readonly document: boolean;
}

/** Draft of a prompt view received from the server. */
export function draftFromView(view: PromptStudioPromptView): IPromptDraft {
  const messages = cloneMessages(view.messages ?? []);
  const texts = copyVariables(view.texts ?? {});
  const variables = copyVariables(view.variables ?? {});
  const draft: IPromptDraft = {
    view,
    revision: view.revision,
    messages: cloneMessages(messages),
    texts: { ...texts },
    variables: copyVariables(variables),
    savedMessages: messages,
    savedTexts: texts,
    savedVariables: copyVariables(variables),
    params: { ...((view.params ?? {}) as Record<string, unknown>) },
    dirtyParams: new Set(),
    provider: view.provider ?? "",
    model: view.model ?? "",
    dirtyModel: false,
    notes: view.notes ?? "",
    dirtyNotes: false,
  };
  pruneDocumentTexts(draft);
  return draft;
}

/** Merges a new patch into a queued one: later keys win; the flags are sticky. */
export function mergeQueuedPatch(
  previous: IQueuedPatch | null,
  incoming: IQueuedPatch
): IQueuedPatch {
  if (!previous) return incoming;
  return {
    patch: { ...previous.patch, ...incoming.patch },
    document: !!(previous.document || incoming.document),
    structural: !!(previous.structural || incoming.structural),
  };
}

/** Whether two parameter values are the same, comparing arrays and plain objects by content. */
export function sameParamValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((entry, index) => sameParamValue(entry, right[index]))
    );
  }
  if (
    left !== null &&
    right !== null &&
    typeof left === "object" &&
    typeof right === "object" &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const leftRecord = left as Record<string, unknown>;
    const rightRecord = right as Record<string, unknown>;
    const keys = Object.keys(leftRecord);
    return (
      keys.length === Object.keys(rightRecord).length &&
      keys.every(
        (key) =>
          Object.prototype.hasOwnProperty.call(rightRecord, key) &&
          sameParamValue(leftRecord[key], rightRecord[key])
      )
    );
  }
  return false;
}

/** Prompt id named by a `/studio/prompts/:promptId` address, or `""` when it names none. */
export function promptIdFromAddress(url: string): string {
  const path = (url || "").split(/[?#]/)[0];
  const match = /^\/studio\/prompts\/([^/]+)\/?$/.exec(path);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Dataset id named by a `/studio/prompts/datasets/:datasetId` address, or `""`. */
export function datasetIdFromAddress(url: string): string {
  const path = (url || "").split(/[?#]/)[0];
  const match = /^\/studio\/prompts\/datasets\/([^/]+)\/?$/.exec(path);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

/** Own-property check for a string-keyed record. */
function hasOwn(target: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key);
}

/** Copy of a variable or text map, keeping own entries such as `__proto__`. */
export function copyVariables(
  source: Readonly<Record<string, string>> | undefined | null
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(source ?? {})) {
    setOwnProperty(out, key, value === undefined || value === null ? "" : String(value));
  }
  return out;
}

/** Deep copy of a message list, so draft edits never touch the server view. */
export function cloneMessages(messages: readonly PromptStudioMessage[]): PromptStudioMessage[] {
  return (messages ?? []).map((message) => ({
    role: message.role,
    blocks: (message.blocks ?? []).map((block) => ({
      ...block,
      variants: (block.variants ?? []).map((variant) => ({ ...variant })),
    })),
  }));
}

/** Drops texts of variants no longer in the draft messages and fills in the missing ones. */
export function pruneDocumentTexts(state: IPromptDraft): void {
  const texts: Record<string, string> = {};
  for (const message of state.messages) {
    for (const block of message.blocks) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants) {
        const id = variant.id;
        const value = hasOwn(state.texts, id)
          ? state.texts[id]
          : hasOwn(state.savedTexts, id)
            ? state.savedTexts[id]
            : "";
        setOwnProperty(texts, id, value);
      }
    }
  }
  state.texts = texts;
}

/** Texts of the text variants present in the draft messages, by variant id. */
export function documentTexts(state: IPromptDraft): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const message of state.messages) {
    for (const block of message.blocks) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants) {
        const id = variant.id;
        const value = hasOwn(state.texts, id)
          ? state.texts[id]
          : hasOwn(state.savedTexts, id)
            ? state.savedTexts[id]
            : "";
        setOwnProperty(texts, id, value);
      }
    }
  }
  return texts;
}

/** Variant ids whose draft text differs from the last server-confirmed text. */
export function dirtyTextIds(state: IPromptDraft): string[] {
  const ids: string[] = [];
  for (const message of state.messages) {
    for (const block of message.blocks) {
      if (block.kind !== "text") continue;
      for (const variant of block.variants) {
        const id = variant.id;
        const local = hasOwn(state.texts, id) ? state.texts[id] : "";
        const saved = hasOwn(state.savedTexts, id) ? state.savedTexts[id] : "";
        if (local !== saved && !ids.includes(id)) ids.push(id);
      }
    }
  }
  return ids;
}

/** Whether the document parts (messages, texts and prompt variables) differ from the stored ones. */
export function documentDiffers(state: IPromptDraft): boolean {
  if (!sameParamValue(state.messages, state.savedMessages)) return true;
  if (dirtyTextIds(state).length) return true;
  const names = new Set([...Object.keys(state.variables), ...Object.keys(state.savedVariables)]);
  for (const name of names) {
    const local = hasOwn(state.variables, name) ? state.variables[name] : undefined;
    const saved = hasOwn(state.savedVariables, name) ? state.savedVariables[name] : undefined;
    if (local !== saved) return true;
  }
  return false;
}

/** Pending local fields of the draft, or `null` when the server has confirmed everything. */
export function pendingPatchOf(state: IPromptDraft): IPendingChange | null {
  const document = documentDiffers(state);
  const patch: Record<string, unknown> = {};
  if (state.dirtyNotes) patch["notes"] = state.notes;
  if (state.dirtyModel) {
    patch["provider"] = state.provider;
    patch["model"] = state.model;
  }
  if (state.dirtyParams.size) patch["params"] = { ...state.params };
  if (!document && !Object.keys(patch).length) return null;
  return { patch, document };
}

/**
 * Whether the draft holds local changes not yet confirmed by the server: document parts (messages,
 * texts and prompt variables), notes, provider/model or params.
 */
export function hasUnsavedDocument(state: IPromptDraft): boolean {
  if (state.dirtyNotes || state.dirtyModel || state.dirtyParams.size) return true;
  return documentDiffers(state);
}

/** PATCH body of the whole local document: messages, the texts of their text variants and variables. */
export function promptDocumentPatch(state: IPromptDraft): Record<string, unknown> {
  return {
    messages: cloneMessages(state.messages),
    texts: documentTexts(state),
    variables: copyVariables(state.variables),
  };
}

/**
 * Applies a server answer to a prompt draft. The revision always advances. The last
 * server-confirmed document (`savedMessages`, `savedTexts`, `savedVariables`) takes what the
 * answer holds, and the local document keeps every value that differs from what the request
 * carried: a local change made while the request was in flight, or a local draft the request did
 * not carry, is never dropped.
 * @param {IPromptDraft} state - the prompt draft to update.
 * @param {PromptStudioPromptView} updated - the server view answered by the PATCH.
 * @param {ISentPatch} sent - what the PATCH carried when it was sent.
 * @return {void}
 * @function applyServerAnswer
 */
export function applyServerAnswer(
  state: IPromptDraft,
  updated: PromptStudioPromptView,
  sent: ISentPatch
): void {
  const savedMessagesBefore = state.savedMessages;
  const savedTextsBefore = state.savedTexts;
  const savedVariablesBefore = state.savedVariables;
  state.view = updated;
  state.revision = updated.revision;

  const serverMessages = cloneMessages(updated.messages ?? []);
  if (sent.messages !== undefined) {
    if (sameParamValue(state.messages, sent.messages)) state.messages = serverMessages;
  } else if (sameParamValue(state.messages, savedMessagesBefore)) {
    state.messages = serverMessages;
  }
  state.savedMessages = serverMessages;

  const serverTexts = copyVariables(updated.texts ?? {});
  const texts: Record<string, string> = {};
  const textIds = new Set([...Object.keys(state.texts), ...Object.keys(serverTexts)]);
  for (const id of textIds) {
    const localHas = Object.prototype.hasOwnProperty.call(state.texts, id);
    const local = localHas ? state.texts[id] : undefined;
    const sentHas = !!sent.texts && Object.prototype.hasOwnProperty.call(sent.texts, id);
    const sentValue = sentHas ? sent.texts![id] : undefined;
    const serverHas = Object.prototype.hasOwnProperty.call(serverTexts, id);
    if (sentHas) {
      if (localHas && local !== sentValue) {
        setOwnProperty(texts, id, local!);
        continue;
      }
      if (serverHas) setOwnProperty(texts, id, serverTexts[id]);
      continue;
    }
    const saved =
      Object.prototype.hasOwnProperty.call(savedTextsBefore, id) ? savedTextsBefore[id] : "";
    if (localHas && (local ?? "") !== saved) {
      setOwnProperty(texts, id, local!);
      continue;
    }
    if (serverHas) setOwnProperty(texts, id, serverTexts[id]);
  }
  state.savedTexts = serverTexts;
  state.texts = texts;

  const serverVariables = copyVariables(updated.variables ?? {});
  const variables: Record<string, string> = {};
  const variableNames = new Set([
    ...Object.keys(state.variables),
    ...Object.keys(serverVariables),
  ]);
  for (const name of variableNames) {
    const localHas = Object.prototype.hasOwnProperty.call(state.variables, name);
    const local = localHas ? state.variables[name] : undefined;
    const sentHas =
      !!sent.variables && Object.prototype.hasOwnProperty.call(sent.variables, name);
    const sentValue = sentHas ? sent.variables![name] : undefined;
    const serverHas = Object.prototype.hasOwnProperty.call(serverVariables, name);
    if (sentHas) {
      if (localHas && local !== sentValue) {
        setOwnProperty(variables, name, local!);
        continue;
      }
      if (serverHas) setOwnProperty(variables, name, serverVariables[name]);
      continue;
    }
    const localDirty =
      localHas &&
      (!Object.prototype.hasOwnProperty.call(savedVariablesBefore, name) ||
        savedVariablesBefore[name] !== local);
    if (localDirty) {
      setOwnProperty(variables, name, local!);
      continue;
    }
    if (serverHas) setOwnProperty(variables, name, serverVariables[name]);
  }
  state.savedVariables = serverVariables;
  state.variables = variables;
  pruneDocumentTexts(state);

  const serverParams = { ...((updated.params ?? {}) as Record<string, unknown>) };
  const params: Record<string, unknown> = { ...serverParams };
  const dirtyParams = new Set<string>();
  for (const key of state.dirtyParams) {
    const localHas = Object.prototype.hasOwnProperty.call(state.params, key);
    const local = localHas ? state.params[key] : undefined;
    const sentHas =
      !!sent.params && Object.prototype.hasOwnProperty.call(sent.params, key);
    const sentValue = sentHas ? sent.params![key] : undefined;
    if (sent.params && sameParamValue(sentValue, local)) continue;
    if (localHas) params[key] = local;
    else delete params[key];
    dirtyParams.add(key);
  }
  state.params = params;
  state.dirtyParams = dirtyParams;

  if (state.dirtyModel) {
    const confirmed =
      sent.provider !== undefined &&
      sent.model !== undefined &&
      sent.provider === state.provider &&
      sent.model === state.model;
    if (confirmed) {
      state.dirtyModel = false;
      state.provider = updated.provider ?? state.provider;
      state.model = updated.model ?? state.model;
    }
  } else {
    state.provider = updated.provider ?? "";
    state.model = updated.model ?? "";
  }

  if (state.dirtyNotes) {
    if (sent.notes !== undefined && sent.notes === state.notes) {
      state.dirtyNotes = false;
      state.notes = updated.notes ?? state.notes;
    }
  } else {
    state.notes = updated.notes ?? "";
  }
}
