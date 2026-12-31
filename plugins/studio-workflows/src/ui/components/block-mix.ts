import {
  BLOCK_PALETTE,
  BLOCK_KINDS,
  type BlockClass,
  type BlockKind,
  type BlockMix,
  type BlockMixBadge,
  type WorkflowBlock,
  type WorkflowDocument,
  type WorkflowTrigger,
} from '@decaf-ts/harness-core/ui/common';

const LLM_KINDS = new Set<BlockKind>(['llm', 'agent']);

/**
 * @description Resolve the block class for a kind.
 * @summary Looks the kind up in {@link BLOCK_PALETTE} and falls back to `deterministic`.
 * @param {BlockKind} kind - the block kind.
 * @returns {BlockClass}
 * @function blockClassOf
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function blockClassOf(kind: BlockKind): BlockClass {
  const entry = BLOCK_PALETTE.find((item) => item.kind === kind);
  return entry?.class ?? 'deterministic';
}

/**
 * @description Whether a kind performs an LLM call.
 * @param {BlockKind} kind - the block kind.
 * @returns {boolean}
 * @function isLlmKind
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function isLlmKind(kind: BlockKind): boolean {
  return LLM_KINDS.has(kind);
}

/**
 * @description Compute the block composition of a workflow document.
 * @summary Counts each kind, rolls kinds up into deterministic/llm/control, and selects a badge.
 * @param {WorkflowDocument} document - the document to summarise.
 * @returns {BlockMix}
 * @function deriveBlockMix
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function deriveBlockMix(document: WorkflowDocument): BlockMix {
  const counts = Object.fromEntries(BLOCK_KINDS.map((kind) => [kind, 0])) as Record<BlockKind, number>;
  for (const node of document?.nodes ?? []) {
    if (node && BLOCK_KINDS.includes(node.kind)) counts[node.kind] += 1;
  }
  const llm = counts.llm + counts.agent;
  const control = counts.trigger + counts.human + counts.parallel + counts.merge;
  const deterministic = counts.command + counts.branch + counts.notify + control;
  const total = document?.nodes?.length ?? 0;
  let badge: BlockMixBadge = 'deterministic';
  if (llm > 0 && deterministic > 0) badge = 'mixed';
  else if (llm > 0) badge = 'llm';
  return { badge, deterministic, llm, control, total, counts };
}

let counter = 0;

/**
 * @description Create a new block with kind-appropriate defaults.
 * @summary Assigns a unique `${kind}-${n}` id and seeds prompt/options/condition defaults per kind.
 * @param {BlockKind} kind - the block kind.
 * @returns {WorkflowBlock}
 * @function newBlock
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function newBlock(kind: BlockKind): WorkflowBlock {
  counter += 1;
  const id = `${kind}-${counter}`;
  const block: WorkflowBlock = { id, kind, label: kind };
  if (kind === 'llm') block.prompt = '{{input}}';
  if (kind === 'agent') block.agentId = '';
  if (kind === 'human') block.options = ['approve', 'reject'];
  if (kind === 'branch') block.condition = 'input';
  if (kind === 'notify') block.message = '{{last}}';
  if (kind === 'command') block.command = 'echo';
  return block;
}

/**
 * @description Create a starter workflow document.
 * @summary Returns a document with a single trigger block set as the entry.
 * @returns {WorkflowDocument}
 * @function defaultDocument
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function defaultDocument(): WorkflowDocument {
  return {
    nodes: [{ id: 'trigger-1', kind: 'trigger', label: 'Trigger' }],
    edges: [],
    entry: 'trigger-1',
  };
}

/**
 * @description Ordered trigger kinds offered by the first-block inspector.
 * @summary Mirrors the five `WorkflowTrigger` discriminators, by-hand first.
 * @const TRIGGER_KINDS
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export const TRIGGER_KINDS = ['manual', 'schedule', 'task', 'ticket', 'github'] as const;

/**
 * @description One of the five trigger kinds.
 * @typedef {('manual'|'schedule'|'task'|'ticket'|'github')} TriggerKind
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export type TriggerKind = (typeof TRIGGER_KINDS)[number];

/**
 * @description Lists that resolve a trigger sentence into names.
 * @summary `columns` names the column of a moved card and `sources` names the
 * ticket source; `listsFailed` says they could not be read.
 * @interface TriggerSentenceContext
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export interface TriggerSentenceContext {
  readonly columns: readonly { id: string; title: string }[];
  readonly sources: readonly { id: string; title: string }[];
  readonly listsFailed?: boolean;
}

/**
 * @description Translation key and interpolation values of a trigger sentence.
 * @interface TriggerSentence
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export interface TriggerSentence {
  readonly key: string;
  readonly params: Record<string, string>;
}

/**
 * @description Resolve the browser IANA time zone name.
 * @summary Falls back to `"UTC"` when the runtime does not report one.
 * @return {string} the time zone name of the browser.
 * @function browserTimeZone
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/**
 * @description Read the trigger of a block, treating an absent or unknown one as by hand.
 * @param {WorkflowTrigger | undefined} trigger - the stored trigger, when any.
 * @return {WorkflowTrigger} the normalized trigger.
 * @function normalizeTrigger
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function normalizeTrigger(trigger: WorkflowTrigger | undefined): WorkflowTrigger {
  if (!trigger || typeof trigger !== 'object') return { kind: 'manual' };
  return (TRIGGER_KINDS as readonly string[]).includes(trigger.kind) ? trigger : { kind: 'manual' };
}

/**
 * @description Default trigger written when a kind is chosen in the inspector.
 * @summary A schedule starts as the daily 09:00 cron in the browser time zone; a
 * ticket starts as new; a card starts as created; GitHub starts with no event.
 * @param {TriggerKind} kind - the chosen trigger kind.
 * @return {WorkflowTrigger} the starting trigger of that kind.
 * @function defaultTrigger
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function defaultTrigger(kind: TriggerKind): WorkflowTrigger {
  switch (kind) {
    case 'schedule':
      return { kind: 'schedule', timing: { kind: 'cron', expression: '0 9 * * *', timeZone: browserTimeZone() } };
    case 'task':
      return { kind: 'task', event: 'created' };
    case 'ticket':
      return { kind: 'ticket', source: '', event: 'new' };
    case 'github':
      return { kind: 'github', event: '' };
    default:
      return { kind: 'manual' };
  }
}

/**
 * @description Cron expression shown in the inspector for a trigger.
 * @summary Reads the expression of a cron schedule; every other timing starts
 * the builder at the daily 09:00 default.
 * @param {WorkflowTrigger | undefined} trigger - the trigger to read.
 * @return {string} the five-field cron expression.
 * @function scheduleCronValue
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function scheduleCronValue(trigger: WorkflowTrigger | undefined): string {
  const normalized = normalizeTrigger(trigger);
  if (normalized.kind !== 'schedule') return '0 9 * * *';
  return normalized.timing.kind === 'cron' ? normalized.timing.expression || '0 9 * * *' : '0 9 * * *';
}

/**
 * @description Say in words when a trigger starts.
 * @summary Returns the translation key and its values; names of a column or a
 * source come from the lists, and fall back to the raw id or to
 * `trigger.listsFailed` when they could not be read.
 * @param {WorkflowTrigger | undefined} trigger - the trigger to describe.
 * @param {TriggerSentenceContext} context - the columns and sources of the workflow's project.
 * @return {TriggerSentence} the key and its interpolation values.
 * @function triggerSentence
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function triggerSentence(
  trigger: WorkflowTrigger | undefined,
  context: TriggerSentenceContext
): TriggerSentence {
  const normalized = normalizeTrigger(trigger);
  switch (normalized.kind) {
    case 'schedule':
      return { key: 'harness.workflow.trigger.says.schedule', params: {} };
    case 'task': {
      if (normalized.event === 'created') {
        return { key: 'harness.workflow.trigger.says.taskCreated', params: {} };
      }
      if (normalized.event === 'approved') {
        return { key: 'harness.workflow.trigger.says.taskApproved', params: {} };
      }
      if (context.listsFailed) {
        return { key: 'harness.workflow.trigger.listsFailed', params: {} };
      }
      const column =
        context.columns.find((entry) => entry.id === normalized.columnId)?.title ?? normalized.columnId ?? '';
      return { key: 'harness.workflow.trigger.says.taskMoved', params: { column } };
    }
    case 'ticket': {
      if (context.listsFailed) {
        return { key: 'harness.workflow.trigger.listsFailed', params: {} };
      }
      const source = context.sources.find((entry) => entry.id === normalized.source)?.title ?? normalized.source ?? '';
      if (normalized.event === 'moved') {
        const status = (normalized.status ?? '').trim();
        return status
          ? { key: 'harness.workflow.trigger.says.ticketMovedTo', params: { source, status } }
          : { key: 'harness.workflow.trigger.says.ticketMoved', params: { source } };
      }
      return { key: 'harness.workflow.trigger.says.ticketNew', params: { source } };
    }
    case 'github':
      return {
        key: 'harness.workflow.trigger.says.github',
        params: { event: (normalized.event ?? '').trim() },
      };
    default:
      return { key: 'harness.workflow.trigger.says.manual', params: {} };
  }
}

function stableKey(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableKey).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableKey(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null) ?? 'null';
}

/**
 * @description Whether two triggers describe the same start.
 * @summary Compares normalized triggers ignoring key order and absent fields.
 * @param {WorkflowTrigger | undefined} left - one trigger.
 * @param {WorkflowTrigger | undefined} right - the other trigger.
 * @return {boolean} `true` when both describe the same start.
 * @function sameTrigger
 * @category Harness UI
 * @memberOf module:for-angular/harness-ui/workflow
 */
export function sameTrigger(left: WorkflowTrigger | undefined, right: WorkflowTrigger | undefined): boolean {
  return stableKey(normalizeTrigger(left)) === stableKey(normalizeTrigger(right));
}

/**
 * @description Format an amount in its currency
 * @summary Two decimals at least and up to four for small prices, so a cost per
 * call and a price per million tokens read alike.
 * @param {number} amount - the amount.
 * @param {string} currency - ISO code of the currency; USD when empty.
 * @return {string} the formatted money.
 * @function formatMoneyAmount
 */
export function formatMoneyAmount(amount: number, currency: string): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const code = currency || 'USD';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(value);
  } catch {
    return `${value} ${code}`;
  }
}

/**
 * @description Short count of tokens: `2.1k`, `1.2M` or the whole number.
 * @param {number} value - the count.
 * @return {string} the compact count.
 * @function compactCount
 */
export function compactCount(value: number): string {
  const whole = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  if (whole >= 1_000_000) return `${(whole / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (whole >= 1000) return `${(whole / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(whole);
}

/**
 * @description Compact time since a moment: `12s`, `2m`, `3h` or `1d`.
 * @param {number} at - the moment in epoch milliseconds.
 * @param {number} [now] - the present moment.
 * @return {string} the compact relative time.
 * @function relativeTimeOf
 */
export function relativeTimeOf(at: number, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/**
 * @description Initials of an agent name, at most two letters.
 * @param {string} name - the visible name.
 * @return {string} the initials, or a dash when the name has no letters.
 * @function initialsOfName
 */
export function initialsOfName(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return '–';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
