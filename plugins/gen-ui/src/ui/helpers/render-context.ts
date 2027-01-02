import { computed, signal } from '@angular/core';
import type { GenuiSpec as SharedSpec } from '../../shared/genui/spec';
import { evaluateComputed } from '../../shared/genui/computed';
import { walkGenuiNodes } from '../../shared/genui/walk-spec';
import type { GenuiConditionState } from '../../shared/genui/conditions';
import type { GenuiComputedCell, GenuiComputedRef, GenuiSpec } from './types/spec';

/**
 * @description Identity of one rendered GenUI block
 * @summary Scopes interaction state and action provenance. `sessionId` ties a
 * block to a chat session, `blockId` to the fence within a message, and
 * `specId` to a particular spec revision.
 * @typedef {Object} GenuiRenderContext
 * @property {string} sessionId Owning chat session.
 * @property {string} blockId Block identifier within the session.
 * @property {string} specId Spec revision identifier.
 * @memberOf module:gen-ui
 */
export interface GenuiRenderContext {
  sessionId: string;
  blockId: string;
  specId: string;
}

/**
 * @description Action emitted by a rendered block
 * @summary Carries the model-defined action name and the collected payload,
 * plus the block/spec identity. {@link DcfHarnessGenUiBlockComponent} forwards it to both
 * the host `action` output and, unless auto-relay is disabled, the harness.
 * @typedef {Object} GenuiActionRequest
 * @property {string} name The model-defined action name.
 * @property {Record<string, unknown>} payload Collected form/choice values.
 * @property {string} blockId Originating block id.
 * @property {string} specId Originating spec id.
 * @memberOf module:gen-ui
 */
export interface GenuiActionRequest {
  name: string;
  payload: Record<string, unknown>;
  blockId: string;
  specId: string;
}

/**
 * @description Action event enriched with its session id
 * @summary The shape handed to {@link GenuiActionService.relay} so the server
 * can attribute the action to a session.
 * @typedef {Object} GenuiActionEvent
 * @property {string} name The model-defined action name.
 * @property {Record<string, unknown>} payload Collected form/choice values.
 * @property {string} blockId Originating block id.
 * @property {string} specId Originating spec id.
 * @property {string} sessionId Owning chat session.
 * @extends GenuiActionRequest
 * @memberOf module:gen-ui
 */
export interface GenuiActionEvent extends GenuiActionRequest {
  sessionId: string;
}

/**
 * @description Request to open a link on behalf of a rendered block
 * @summary Emitted instead of navigating directly so the host can apply its
 * own routing or file-open policy.
 * @typedef {Object} GenuiOpenLinkEvent
 * @property {string} href The already-validated destination.
 * @property {string} blockId Originating block id.
 * @property {string} specId Originating spec id.
 * @memberOf module:gen-ui
 */
export interface GenuiOpenLinkEvent {
  href: string;
  blockId: string;
  specId: string;
}

/**
 * @description Currency-formatted table cell read as a number
 * @summary Carries the value and the format used to render a same-format total. `group` and
 * `decimal` are empty when the cell does not carry that separator, which leaves that part of the
 * format open: a column takes the format of the cells that have separators and guesses it only
 * when none has.
 * @property {number} value Parsed amount.
 * @property {string} currency Currency symbol or ISO 4217 code found in the cell.
 * @property {string} prefix Text before the number, including its spacing.
 * @property {string} suffix Text after the number, including its spacing.
 * @property {string} group Thousands separator, or `""` when the cell has no separator.
 * @property {string} decimal Decimal separator, or `""` when the cell has no separator.
 * @property {number} fractionDigits Digits written after the decimal separator.
 * @interface GenuiMoneyCell
 * @memberOf module:gen-ui
 */
export interface GenuiMoneyCell {
  value: number;
  currency: string;
  prefix: string;
  suffix: string;
  group: string;
  decimal: string;
  fractionDigits: number;
}

const MONEY_SYMBOL = '(?:R\\$|US\\$|\\$|€|£|¥|₹)';
const MONEY_ISO = '[A-Z]{3}';
const MONEY_MULTIPLIER = '[kKmMbB]';
const MONEY_SYMBOLS = new Set(['R$', 'US$', '$', '€', '£', '¥', '₹']);
/** Active ISO 4217 currency codes the runtime knows. */
const MONEY_ISO_CODES = new Set(Intl.supportedValuesOf('currency'));
/** ISO codes whose usual format groups with `.` and writes decimals with `,`. */
const COMMA_DECIMAL_CODES = new Set([
  'ARS', 'BGN', 'BRL', 'CLP', 'COP', 'CZK', 'DKK', 'EUR', 'HUF', 'IDR', 'ISK',
  'NOK', 'PLN', 'RON', 'RUB', 'SEK', 'TRY', 'UAH', 'VND',
]);
const MONEY_TEXT = new RegExp(
  `^(?:(?<signA>[+-])\\s*)?(?:(?<prefix>${MONEY_SYMBOL}|${MONEY_ISO})(?<prefixSpace>\\s*))?(?:(?<signB>[+-])\\s*)?(?<digits>\\d(?:[\\d.,\\s]*\\d)?)(?<suffixSpace>\\s*)(?:(?<multiplier>${MONEY_MULTIPLIER})|(?<suffix>${MONEY_SYMBOL}|${MONEY_ISO}))?$`,
  'u'
);

function parseMoneyAmount(
  raw: string
): { value: number; group: string; decimal: string; fractionDigits: number } | undefined {
  const space = /\s/u.exec(raw)?.[0] ?? '';
  const dots = (raw.match(/\./g) ?? []).length;
  const commas = (raw.match(/,/g) ?? []).length;
  let group = '';
  let decimal = '';
  if (space !== '') {
    // Spaces group thousands; a single `.` or `,` may be the decimal separator.
    if (dots && commas) return undefined;
    group = space;
    decimal = dots ? '.' : commas ? ',' : '';
  } else if (dots && commas) {
    decimal = raw.lastIndexOf('.') > raw.lastIndexOf(',') ? '.' : ',';
    group = decimal === '.' ? ',' : '.';
  } else if (dots || commas) {
    const separator = dots ? '.' : ',';
    const count = dots || commas;
    const trailing = raw.length - raw.lastIndexOf(separator) - 1;
    const whole = raw.slice(0, raw.indexOf(separator));
    // A whole part of 0, or one with a leading zero, is always a decimal fraction ($0.125).
    const zeroWhole = /^0/.test(whole);
    if (count > 1 || (trailing === 3 && !zeroWhole)) {
      group = separator;
      decimal = '';
    } else {
      decimal = separator;
      group = '';
    }
  }
  let integer = raw;
  let fraction = '';
  if (decimal !== '' && raw.includes(decimal)) {
    const index = raw.lastIndexOf(decimal);
    integer = raw.slice(0, index);
    fraction = raw.slice(index + 1);
  }
  if (fraction !== '' && !/^\d+$/.test(fraction)) return undefined;
  const groups = group === '' ? [integer] : space !== '' ? integer.split(/\s+/u) : integer.split(group);
  if (groups.length > 1) {
    if (!/^\d{1,3}$/.test(groups[0]!) || !groups.slice(1).every((part) => /^\d{3}$/.test(part))) return undefined;
  } else if (!/^\d+$/.test(integer)) {
    return undefined;
  }
  const value = Number(`${groups.join('')}${fraction ? `.${fraction}` : ''}`);
  return Number.isFinite(value) ? { value, group, decimal, fractionDigits: fraction.length } : undefined;
}

/**
 * @description Separators assumed for a currency amount that has no separator at all
 * @summary Used only when no cell of the column carries a separator; a cell that has one sets the
 * format of the whole column.
 * @param {string} currency Currency symbol or ISO 4217 code found in the cell.
 * @return {{ group: string; decimal: string }} The assumed thousands and decimal separators.
 * @function guessMoneySeparators
 * @memberOf module:gen-ui
 */
export function guessMoneySeparators(currency: string): { group: string; decimal: string } {
  if (currency === '$' || currency === 'US$' || currency === '£') return { group: ',', decimal: '.' };
  if (MONEY_ISO_CODES.has(currency)) {
    return COMMA_DECIMAL_CODES.has(currency) ? { group: '.', decimal: ',' } : { group: ',', decimal: '.' };
  }
  return { group: '.', decimal: ',' };
}

/**
 * @description Format a summed currency total in the format of the column's cells
 * @param {number} total Summed amount.
 * @param {GenuiMoneyCell} format Cell whose prefix, suffix and separators the total follows; empty
 * separators fall back to {@link guessMoneySeparators}.
 * @param {number} fractionDigits Fraction digits to show.
 * @return {string} The formatted total; a total that rounds to zero carries no minus sign.
 * @function formatMoneyCell
 * @memberOf module:gen-ui
 */
export function formatMoneyCell(total: number, format: GenuiMoneyCell, fractionDigits: number): string {
  const absolute = Math.abs(total);
  const written = fractionDigits > 0 ? absolute.toFixed(fractionDigits) : String(Math.round(absolute * 100) / 100);
  const negative = total < 0 && Number(written) !== 0;
  const guessed = guessMoneySeparators(format.currency);
  const group = format.group || guessed.group;
  const decimal = format.decimal || guessed.decimal;
  const [integer = '0', fraction] = written.split('.');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${negative ? '-' : ''}${format.prefix}${grouped}${fraction === undefined ? '' : `${decimal}${fraction}`}${format.suffix}`;
}

/**
 * @description Empty context used before a real context is supplied
 * @constant
 * @type {GenuiRenderContext}
 * @memberOf module:gen-ui
 */
export const EMPTY_GENUI_CONTEXT: GenuiRenderContext = {
  sessionId: '',
  blockId: 'block',
  specId: 'spec',
};

/**
 * @description Derive the render context for one GenUI fence segment
 * @summary A text part with a single GenUI fence keeps the base context
 * unchanged so previously persisted interaction state rehydrates. When a part
 * carries more than one GenUI fence, the segment index is appended to `specId`
 * so every block reads, writes and relays its own identity.
 * @param {GenuiRenderContext} context Base context built for the text part.
 * @param {number} index Zero-based index of the GenUI segment within the part.
 * @param {number} total Total number of GenUI segments in the part.
 * @returns {GenuiRenderContext} The context for this segment.
 * @function genuiSegmentContext
 * @memberOf module:gen-ui
 */
export function genuiSegmentContext(
  context: GenuiRenderContext,
  index: number,
  total: number,
): GenuiRenderContext {
  if (total <= 1) return context;
  return { ...context, specId: `${context.specId}:${index}` };
}

/**
 * @description Reactive interaction state for one rendered GenUI block
 * @summary Holds the spec, render context, field values, choice answers, and
 * the submit/lock round as Angular signals. Derived signals expose the
 * condition state and evaluated computed values, so templates and helpers stay
 * in sync without manual subscriptions. Secret input ids are tracked so values
 * are filtered from persistence and submissions.
 * @class GenuiBlockState
 * @example
 * ```typescript
 * const state = new GenuiBlockState();
 * state.configure({ items: [] }, { sessionId: "s", blockId: "b", specId: "1" }, new Set());
 * state.setField("name", "Ada");
 * console.log(state.fields().name); // "Ada"
 * ```
 */
export class GenuiBlockState {
  readonly spec = signal<GenuiSpec>({ items: [] });
  readonly context = signal<GenuiRenderContext>(EMPTY_GENUI_CONTEXT);
  readonly fields = signal<Record<string, string>>({});
  readonly numericValues = signal<Record<string, string>>({});
  readonly answers = signal<Record<string, string>>({});
  readonly multiAnswers = signal<Record<string, string[]>>({});
  readonly locked = signal(false);
  readonly round = signal(0);
  readonly secretIds = signal<ReadonlySet<string>>(new Set<string>());

  onAction?: (name: string, payload: Record<string, unknown>) => void;
  onOpenLink?: (href: string) => void;

  readonly conditions = computed<GenuiConditionState>(() => ({
    fields: this.fields(),
    answers: this.answers(),
    multiAnswers: this.multiAnswers(),
  }));

  /** What each control of the spec shows before the user changes it, by field id; never a password. */
  readonly presets = computed<ReadonlyMap<string, string>>(() => {
    const presets = new Map<string, string>();
    walkGenuiNodes(this.spec() as unknown as SharedSpec, (node) => {
      const { type, id, value, inputType, options, selected } = node as unknown as Record<string, unknown>;
      if (typeof id !== 'string' || inputType === 'password') return;
      if (type === 'select' && Array.isArray(options)) presets.set(id, String(options[selected as number] ?? ''));
      else if (['input', 'textarea', 'segmented-control', 'slider'].includes(String(type))) presets.set(id, String(value ?? ''));
    });
    return presets;
  });

  private readonly evaluation = computed(() => evaluateComputed(this.spec() as unknown as SharedSpec, { ...this.fields(), ...this.numericValues() }));

  readonly computedValues = computed<Record<string, number>>(() => this.evaluation().values);

  /**
   * @description Install the spec and treating secrets for this block
   * @summary Replaces the spec and context signals and records the secret field
   * ids; it does not reset interaction values (use {@link GenuiBlockState.hydrate}
   * or {@link GenuiBlockState.reset}).
   * @param {GenuiSpec} spec The spec to render.
   * @param {GenuiRenderContext} context The block identity.
   * @param {ReadonlySet<string>} secretIds Secret field ids to filter out.
   * @returns {void}
   */
  configure(spec: GenuiSpec, context: GenuiRenderContext, secretIds: ReadonlySet<string>): void {
    this.spec.set(spec);
    this.context.set(context);
    this.secretIds.set(secretIds);
  }

  /**
   * @description Replace interaction values from a persisted snapshot
   * @summary Drops any stored values whose ids are currently secret, then
   * restores answers, multi-answers, lock, and round.
   * @param {Object} state The snapshot to restore.
   * @param {Record<string, string>} [state.fields] Field restore values.
   * @param {Record<string, string>} [state.numericValues] Numeric restore values.
   * @param {Record<string, string>} [state.answers] Single answers.
   * @param {Record<string, string[]>} [state.multiAnswers] Multi answers.
   * @param {boolean} [state.locked] Lock flag.
   * @param {number} [state.round] Reset round.
   * @returns {void}
   */
  hydrate(state: {
    fields?: Record<string, string>;
    numericValues?: Record<string, string>;
    answers?: Record<string, string>;
    multiAnswers?: Record<string, string[]>;
    locked?: boolean;
    round?: number;
  }): void {
    const secret = this.secretIds();
    this.fields.set(Object.fromEntries(Object.entries(state.fields ?? {}).filter(([id]) => !secret.has(id))));
    this.numericValues.set(
      Object.fromEntries(Object.entries(state.numericValues ?? {}).filter(([id]) => !secret.has(id)))
    );
    this.answers.set(state.answers ?? {});
    this.multiAnswers.set(state.multiAnswers ?? {});
    this.locked.set(state.locked === true);
    this.round.set(state.round ?? 0);
  }

  /**
   * @description Read the current interaction values as a serializable snapshot
   * @summary Used by {@link saveBlockState}; secret filtering happens at the
   * persistence boundary, not here.
   * @returns {Object} The current fields, answers, lock, and round.
   */
  snapshot(): {
    fields: Record<string, string>;
    numericValues: Record<string, string>;
    answers: Record<string, string>;
    multiAnswers: Record<string, string[]>;
    locked: boolean;
    round: number;
  } {
    return {
      fields: this.fields(),
      numericValues: this.numericValues(),
      answers: this.answers(),
      multiAnswers: this.multiAnswers(),
      locked: this.locked(),
      round: this.round(),
    };
  }

  /**
   * @description Store a field value in both the text and numeric stores
   * @param {string} id Field id.
   * @param {string} value Raw value as entered.
   * @returns {void}
   */
  setField(id: string, value: string): void {
    this.fields.update((current) => ({ ...current, [id]: value }));
    this.numericValues.update((current) => ({ ...current, [id]: value }));
  }

  /**
   * @description Record a single-choice answer for a group
   * @param {string} group Answer group id.
   * @param {string} choice Selected label.
   * @returns {void}
   */
  setAnswer(group: string, choice: string): void {
    this.answers.update((current) => ({ ...current, [group]: choice }));
  }

  /**
   * @description Add or remove a multi-choice answer for a group
   * @param {string} group Answer group id.
   * @param {string} choice The label to toggle.
   * @param {boolean} checked Whether the label is selected.
   * @returns {void}
   */
  toggleMulti(group: string, choice: string, checked: boolean): void {
    this.multiAnswers.update((current) => {
      const existing = current[group] ?? [];
      const next = checked
        ? existing.includes(choice)
          ? existing
          : [...existing, choice]
        : existing.filter((entry) => entry !== choice);
      return { ...current, [group]: next };
    });
  }

  /**
   * @description Clear all interaction values and advance the reset round
   * @summary The incremented round invalidates any in-flight grade or stale
   * form submission.
   * @returns {void}
   */
  reset(): void {
    this.fields.set({});
    this.numericValues.set({});
    this.answers.set({});
    this.multiAnswers.set({});
    this.locked.set(false);
    this.round.update((value) => value + 1);
  }

  /**
   * @description Read a non-empty field value
   * @summary Returns `undefined` for a missing id or an empty string so callers
   * can distinguish "not set" from "set to empty".
   * @param {string|undefined} id Field id.
   * @returns {string|undefined} The value or `undefined`.
   */
  fieldValue(id: string | undefined): string | undefined {
    if (id === undefined) return undefined;
    const value = this.fields()[id];
    return value === undefined || value === '' ? undefined : value;
  }

  /**
   * @description Resolve a computed reference to its numeric value
   * @param {string|GenuiComputedRef} ref A computed id or `{ $computed }` ref.
   * @returns {number|undefined} The resolved value, or `undefined` when unresolved.
   */
  resolveComputedRef(ref: string | GenuiComputedRef): number | undefined {
    const id = typeof ref === 'string' ? ref : ref.$computed;
    return this.computedValues()[id];
  }

  /**
   * @description Emit an action through the configured callback
   * @summary Ignores empty/whitespace action names; the callback is supplied by
   * {@link DcfHarnessGenUiBlockComponent} and fans out to the host output and relay.
   * @param {string|undefined} name The action name.
   * @param {Record<string, unknown>} payload Collected values.
   * @returns {void}
   */
  fire(name: string | undefined, payload: Record<string, unknown>): void {
    if (name === undefined || name.trim() === '') return;
    this.onAction?.(name.trim(), payload);
  }

  /**
   * @description Report a validated link request to the host
   * @param {string} href The already-validated link destination.
   * @returns {void}
   */
  fireFileLink(href: string): void {
    this.onOpenLink?.(href);
  }

  /**
   * @description Render a table cell to display text
   * @summary Handles computed refs (formatted through the field definition),
   * preformatted computed cells, `null`, and primitives.
   * @param {unknown} cell The raw cell value.
   * @returns {string} Display text.
   */
  resolveCell(cell: unknown): string {
    if (cell !== null && typeof cell === 'object' && '$computed' in cell) {
      const value = this.resolveComputedRef(cell as GenuiComputedRef);
      return value === undefined ? '' : (this.evaluation().formatted[(cell as GenuiComputedRef).$computed] ?? String(value));
    }
    if (cell !== null && typeof cell === 'object' && 'formatted' in cell) {
      return String((cell as GenuiComputedCell).formatted);
    }
    return cell === null || cell === undefined ? '' : String(cell);
  }

  /**
   * @description Coerce a table cell to a finite number when possible
   * @summary Accepts numbers, computed refs/cells, and numeric strings with
   * thousands separators. Returns `undefined` for non-numeric text so bar/delta
   * cells can fall back to plain text.
   * @param {unknown} cell The raw cell value.
   * @returns {number|undefined} The numeric value, or `undefined`.
   */
  numericCell(cell: unknown): number | undefined {
    if (typeof cell === 'number') return Number.isFinite(cell) ? cell : undefined;
    if (cell !== null && typeof cell === 'object' && '$computed' in cell) {
      return this.resolveComputedRef(cell as GenuiComputedRef);
    }
    if (cell !== null && typeof cell === 'object' && 'value' in cell) {
      const value = Number((cell as GenuiComputedCell).value);
      return Number.isFinite(value) ? value : undefined;
    }
    if (typeof cell === 'string') {
      const money = this.moneyCell(cell);
      if (money) return money.value;
      const parsed = Number(cell.replace(/,/g, '').trim());
      return Number.isFinite(parsed) && cell.trim() !== '' ? parsed : undefined;
    }
    return undefined;
  }

  /**
   * @description Read a currency-formatted table cell
   * @summary Accepts a number with a currency symbol or ISO 4217 code before (`R$ 1.000`,
   * `$1,000.50`, `USD 10`) or after (`1.000,50 €`, `10 USD`). Parentheses around the whole cell
   * make it negative (`(R$ 10)`); a suffix multiplier scales the value (`$1.2M`, `$300k`). Spaces
   * group thousands (`1 000,50`). With both a group and a decimal separator the rightmost
   * separator is decimal. A single `.` or `,` is a thousands separator only when it is followed by
   * exactly three digits and the whole part is not zero nor has a leading zero (`1.000` = 1000,
   * `$0.125` = 0.125); any other single separator is decimal. A separator absent from the cell is
   * empty in the result (`group` and/or `decimal`), leaving that part of the format open. Plain
   * numbers without a currency symbol or code are not money cells.
   * @param {unknown} cell The cell value.
   * @returns {GenuiMoneyCell|undefined} The parsed amount and its format, or `undefined`.
   */
  moneyCell(cell: unknown): GenuiMoneyCell | undefined {
    if (typeof cell !== 'string') return undefined;
    let text = cell.trim();
    let parenthesized = false;
    if (text.startsWith('(') && text.endsWith(')')) {
      text = text.slice(1, -1).trim();
      parenthesized = true;
    }
    const match = MONEY_TEXT.exec(text);
    const groups = match?.groups;
    if (!groups) return undefined;
    const { signA, signB, prefix, prefixSpace, digits, suffixSpace, suffix, multiplier } = groups;
    if ((!prefix && !suffix) || (prefix && suffix) || (signA && signB)) return undefined;
    const currency = prefix ?? suffix!;
    if (!MONEY_SYMBOLS.has(currency) && !MONEY_ISO_CODES.has(currency)) return undefined;
    const parsed = parseMoneyAmount(digits!);
    if (!parsed) return undefined;
    const factor = multiplier === undefined ? 1 : multiplier.toLowerCase() === 'k' ? 1e3 : multiplier.toLowerCase() === 'm' ? 1e6 : 1e9;
    const sign = parenthesized || signA === '-' || signB === '-' ? -1 : 1;
    return {
      value: sign * parsed.value * factor,
      currency,
      prefix: prefix ? `${prefix}${prefixSpace ?? ''}` : '',
      suffix: suffix ? `${suffixSpace ?? ''}${suffix}` : '',
      group: parsed.group,
      decimal: parsed.decimal,
      fractionDigits: Math.max(0, parsed.fractionDigits - Math.round(Math.log10(factor))),
    };
  }
}

/**
 * @description Collect ids of password inputs that must never leave the client
 * @summary Walks `items` and `tabs` children and records the `id` of every
 * `input` node whose `inputType` is `password`.
 * @param {GenuiSpec} spec The spec to scan.
 * @returns {ReadonlySet<string>} Secret field ids.
 * @function
 * @memberOf module:gen-ui
 */
export function collectSecretIds(spec: GenuiSpec): ReadonlySet<string> {
  const secret = new Set<string>();
  const walk = (nodes: unknown[]): void => {
    for (const node of nodes) {
      if (node === null || typeof node !== 'object') continue;
      const anyNode = node as {
        type?: string;
        id?: string;
        inputType?: string;
        items?: unknown[];
        tabs?: { items?: unknown[] }[];
      };
      if (anyNode.type === 'input' && anyNode.inputType === 'password' && typeof anyNode.id === 'string') {
        secret.add(anyNode.id);
      }
      if (Array.isArray(anyNode.items)) walk(anyNode.items);
      if (Array.isArray(anyNode.tabs)) {
        for (const tab of anyNode.tabs) if (Array.isArray(tab.items)) walk(tab.items);
      }
    }
  };
  walk(spec.items);
  return secret;
}
