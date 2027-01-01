import { randomHex, randomInteger } from "./random.js";
import { isOpenSkyEffect, type OpenSkyStep } from "./actions.js";
import {
  spokenStop,
  withoutTrailingPunctuation,
} from "./language.js";

/**
 * @description Default approval record lifetime in milliseconds.
 * @summary Twenty-four seconds; used when an approval is created without an
 * explicit timeout.
 * @constant
 * @type {number}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_APPROVAL_TIMEOUT_MS = 24000;
/**
 * @description Example approval numbers excluded from generated numbers.
 * @constant
 * @type {readonly number[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_APPROVAL_EXAMPLES = [21, 35] as const;

/**
 * @description Generates a random spoken approval number.
 * @summary Picks an integer from 22 to 99, skipping multiples of ten, the
 * previously issued number and the documented examples.
 * @param {number} [last] - previously issued number to avoid.
 * @returns {number} generated approval number.
 * @function newApprovalNumber
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function newApprovalNumber(last?: number): number {
  let number: number;
  do {
    number = randomInteger(22, 100);
  } while (
    number % 10 === 0 ||
    number === last ||
    (OPEN_SKY_APPROVAL_EXAMPLES as readonly number[]).includes(number)
  );
  return number;
}

const BARE = (text: unknown): string =>
  String(text)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const REFUSALS = [
  ...["no", "cancel", "stop", "dont", "no thanks", "dont do it"],
  ...["아니", "아니요", "아니오", "안 돼", "하지 마", "취소"],
  ...["不", "不要", "不用", "不行", "否", "取消"],
];

/**
 * @description Parses an approval number from a spoken yes phrase.
 * @summary Returns `null` for a bare yes word, a number when a yes word is
 * followed by digits, and `undefined` when the phrase is not an approval.
 * @param {string} said - normalized spoken text.
 * @param {string} yes - configured yes word.
 * @returns {number|null|undefined} approved number, bare approval (`null`) or
 * `undefined` when unrecognized.
 * @function numberSaid
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function numberSaid(said: string, yes: string): number | null | undefined {
  const text = said.replaceAll(" ", "");
  for (const word of [BARE(yes).replaceAll(" ", ""), "allow"]) {
    if (text === word) return null;
    if (text.startsWith(word) && /^\d+$/.test(text.slice(word.length))) {
      return Number(text.slice(word.length));
    }
  }
  return undefined;
}

/**
 * @description Options for interpreting a spoken approval answer.
 * @interface SpokenAnswerOptions
 * @property {string} yes - spoken yes word.
 * @property {string} no - spoken no word.
 * @property {number} number - approval number being confirmed.
 * @property {boolean} strict - require the exact approval number.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface SpokenAnswerOptions {
  yes: string;
  no: string;
  number: number;
  strict: boolean;
}

/**
 * @description Interprets a spoken approval answer.
 * @summary Recognizes refusals in several languages, stop words, exact or bare
 * approvals, and returns `null` when the answer does not confirm the approval.
 * @param {string} text - spoken answer.
 * @param {SpokenAnswerOptions} options - approval vocabulary and target number.
 * @returns {boolean|null} `true` when approved, `false` when refused, `null`
 * when unclear or mismatched.
 * @function spokenAnswer
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function spokenAnswer(
  text: string,
  options: SpokenAnswerOptions
): boolean | "down" | "up" | null {
  const said = BARE(text);
  if (!said) return null;
  const words = BARE(text);
  if (
    [said, words].some(
      (candidate) =>
        candidate === BARE(options.no) || REFUSALS.includes(candidate)
    )
  ) {
    return false;
  }
  if (spokenStop(text)) return false;
  const allowed = numberSaid(said, options.yes);
  if (allowed === undefined) return null;
  return allowed === options.number ||
    (allowed === null && !options.strict)
    ? true
    : null;
}

/**
 * @description Finds the button matching a spoken answer.
 * @summary Matches normalized text to a button label, or to a dismiss action
 * for `ok`, `okay` or `close`.
 * @param {string} text - spoken answer.
 * @param {Array<{label: string, act: string}>} buttons - candidate buttons.
 * @returns {number} index of the matching button, or `-1` when none matches.
 * @function spokenButton
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function spokenButton(
  text: string,
  buttons: Array<{ label: string; act: string }>
): number {
  const said = BARE(text);
  return buttons.findIndex(
    ({ label, act }) =>
      said === BARE(label) ||
      (act === "dismiss" && ["ok", "okay", "close"].includes(said))
  );
}

/**
 * @description Single-use target binding for an approval.
 * @interface ApprovalBinding
 * @property {string} surface - surface id the approval is bound to.
 * @property {string} op - operation name.
 * @property {string} target - target identifier.
 * @property {number} rev - target revision.
 * @property {Record<string, unknown>} args - operation arguments.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ApprovalBinding {
  surface: string;
  op: string;
  target: string;
  rev: number;
  args: Record<string, unknown>;
}

/**
 * @description Stored approval record.
 * @interface ApprovalRecord
 * @property {string} id - approval id.
 * @property {number} number - spoken approval number.
 * @property {ApprovalBinding} binding - bound surface, target, revision and
 * arguments.
 * @property {string} principal - requester identity that cannot self-approve.
 * @property {"pending"|"approved"|"denied"|"expired"|"consumed"} status -
 * current lifecycle state.
 * @property {string} [actor] - approver identity.
 * @property {number} createdAt - creation timestamp.
 * @property {number} expiresAt - expiry timestamp.
 * @property {boolean} consumed - true once the approval has been used.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ApprovalRecord {
  id: string;
  number: number;
  binding: ApprovalBinding;
  principal: string;
  status: "pending" | "approved" | "denied" | "expired" | "consumed";
  actor?: string;
  createdAt: number;
  expiresAt: number;
  consumed: boolean;
}

/**
 * @description Input for creating an approval record.
 * @interface ApprovalCreateInput
 * @property {string} [surface="desktop"] - surface id.
 * @property {string} op - operation name.
 * @property {string} target - target identifier.
 * @property {number} rev - target revision.
 * @property {Record<string, unknown>} args - operation arguments.
 * @property {string} principal - requester identity.
 * @property {number} [timeoutMs] - lifetime override in milliseconds.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ApprovalCreateInput {
  surface?: string;
  op: string;
  target: string;
  rev: number;
  args: Record<string, unknown>;
  principal: string;
  timeoutMs?: number;
}

/**
 * @description Injectable dependencies for {@link OpenSkyApprovalStore}.
 * @interface ApprovalStoreOptions
 * @property {function(): number} [now] - clock returning epoch milliseconds.
 * @property {function(): string} [idFactory] - approval id generator.
 * @property {function(number): number} [numberFactory] - spoken number
 * generator.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ApprovalStoreOptions {
  now?: () => number;
  idFactory?: () => string;
  numberFactory?: (last?: number) => number;
}

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = stableValue((value as Record<string, unknown>)[key]);
        return result;
      }, {});
  }
  return value;
}

/**
 * @description Serializes arguments with deterministically sorted keys.
 * @param {Record<string, unknown>} args - arguments to serialize.
 * @returns {string} stable JSON representation used for binding comparison.
 * @function stableArgs
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function stableArgs(args: Record<string, unknown>): string {
  return JSON.stringify(stableValue(args));
}

/**
 * @description In-memory single-use approval record store.
 * @summary Creates numbered approvals with a 24-second default lifetime, denies
 * self-approval, verifies the bound surface, operation, target, revision and
 * stable arguments, and enforces single use via {@link consume}.
 * @class OpenSkyApprovalStore
 * @example
 * import { OpenSkyApprovalStore } from "@decaf-ts/harness-opensky";
 *
 * const store = new OpenSkyApprovalStore();
 * const record = store.create({
 *   op: "desktop.input.batch",
 *   target: "window-1",
 *   rev: 2,
 *   args: { steps: [] },
 *   principal: "alice",
 * });
 * store.approve(record.id, "bob");
 * @category OpenSky
 */
export class OpenSkyApprovalStore {
  private readonly records = new Map<string, ApprovalRecord>();
  private readonly now: () => number;
  private readonly idFactory: () => string;
  private readonly numberFactory: (last?: number) => number;
  private lastNumber: number | undefined;

  constructor(options: ApprovalStoreOptions = {}) {
    this.now = options.now ?? (() => Date.now());
    this.idFactory =
      options.idFactory ?? (() => `ap_${randomHex(10)}`);
    this.numberFactory = options.numberFactory ?? newApprovalNumber;
  }

  /**
   * @description Creates and stores a pending approval record.
   * @param {ApprovalCreateInput} input - approval request details.
   * @returns {ApprovalRecord} created pending record.
   */
  create(input: ApprovalCreateInput): ApprovalRecord {
    const createdAt = this.now();
    const timeout = input.timeoutMs ?? OPEN_SKY_APPROVAL_TIMEOUT_MS;
    const number = this.numberFactory(this.lastNumber);
    this.lastNumber = number;
    const record: ApprovalRecord = {
      id: this.idFactory(),
      number,
      binding: {
        surface: input.surface ?? "desktop",
        op: input.op,
        target: input.target,
        rev: input.rev,
        args: { ...input.args },
      },
      principal: input.principal,
      status: "pending",
      createdAt,
      expiresAt: createdAt + timeout,
      consumed: false,
    };
    this.records.set(record.id, record);
    return record;
  }

  private checkExpiry(record: ApprovalRecord): void {
    if (record.status === "pending" && this.now() > record.expiresAt) {
      record.status = "expired";
    }
  }

  /**
   * @description Approves a pending record on behalf of a different actor.
   * @param {string} id - approval id.
   * @param {string} actor - approver identity.
   * @returns {ApprovalRecord} approved record.
   * @throws {Error} when missing, expired, already used, or self-approved.
   */
  approve(id: string, actor: string): ApprovalRecord {
    const record = this.require(id);
    this.checkExpiry(record);
    if (record.status === "expired") {
      throw new Error("Approval expired.");
    }
    if (record.consumed) throw new Error("Approval was already used.");
    if (record.status !== "pending") {
      throw new Error("Approval is not pending.");
    }
    const normalizedActor = actor.trim().toLowerCase();
    if (!normalizedActor || normalizedActor === record.principal.trim().toLowerCase()) {
      throw new Error("Self-approval is not allowed.");
    }
    record.status = "approved";
    record.actor = actor.trim();
    return record;
  }

  /**
   * @description Denies an approval record.
   * @param {string} id - approval id.
   * @param {string} [actor] - optional actor identity.
   * @returns {ApprovalRecord} denied record.
   * @throws {Error} when missing or already consumed.
   */
  deny(id: string, actor?: string): ApprovalRecord {
    const record = this.require(id);
    this.checkExpiry(record);
    if (record.consumed) throw new Error("Approval was already used.");
    record.status = "denied";
    if (actor) record.actor = actor;
    return record;
  }

  /**
   * @description Verifies an approved record against a request binding.
   * @summary Checks expiry, consumed state, status, surface, operation, target,
   * revision, stable arguments and non-self-approval.
   * @param {string} id - approval id.
   * @param {object} request - operation binding to compare.
   * @param {string} [actor] - verifying actor identity.
   * @returns {ApprovalRecord} matching approved record.
   * @throws {Error} when the record is not approved or does not match.
   */
  verify(
    id: string,
    request: {
      op: string;
      target: string;
      rev: number;
      args: Record<string, unknown>;
      surface?: string;
      principal?: string;
    },
    actor?: string
  ): ApprovalRecord {
    const record = this.require(id);
    this.checkExpiry(record);
    if (record.consumed) throw new Error("Approval was already used.");
    if (record.status === "pending") throw new Error("Approval is still pending.");
    if (record.status === "expired") throw new Error("Approval expired.");
    if (record.status !== "approved") throw new Error("Approval was not granted.");
    const binding = record.binding;
    if (binding.surface !== (request.surface ?? "desktop")) {
      throw new Error("Approval is not bound to this surface.");
    }
    if (binding.op !== request.op) {
      throw new Error("Approval does not match this operation.");
    }
    if (binding.target !== request.target) {
      throw new Error("Approval does not match this target.");
    }
    if (binding.rev !== request.rev) {
      throw new Error("Approval does not match this revision.");
    }
    if (stableArgs(binding.args) !== stableArgs(request.args)) {
      throw new Error("Approval does not match these arguments.");
    }
    const approver = (actor ?? record.actor ?? "").trim().toLowerCase();
    if (!approver || approver === record.principal.trim().toLowerCase()) {
      throw new Error("Self-approval is not allowed.");
    }
    return record;
  }

  /**
   * @description Marks an approved record as consumed for single use.
   * @param {string} id - approval id.
   * @returns {ApprovalRecord} consumed record.
   * @throws {Error} when missing, already used, expired or not approved.
   */
  consume(id: string): ApprovalRecord {
    const record = this.require(id);
    this.checkExpiry(record);
    if (record.consumed) throw new Error("Approval was already used.");
    if (record.status !== "approved") {
      throw new Error("Approval was not granted.");
    }
    record.consumed = true;
    record.status = "consumed";
    return record;
  }

  /**
   * @description Looks up an approval record and refreshes its expiry state.
   * @param {string} id - approval id.
   * @returns {ApprovalRecord|undefined} record when found.
   */
  get(id: string): ApprovalRecord | undefined {
    const record = this.records.get(id);
    if (record) this.checkExpiry(record);
    return record;
  }

  private require(id: string): ApprovalRecord {
    const record = this.records.get(id);
    if (!record) throw new Error("Approval was not found.");
    return record;
  }
}

/**
 * @description User-facing preview of a step awaiting approval.
 * @interface ApprovalPreview
 * @property {string} title - question title.
 * @property {string} details - supporting detail text.
 * @property {string} kind - risk/effect kind.
 * @property {string} [target] - named target when available.
 * @property {OpenSkyStep} step - step being reviewed.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface ApprovalPreview {
  title: string;
  details: string;
  kind: string;
  target?: string;
  step: OpenSkyStep;
}

/**
 * @description Builds the approval preview for a step.
 * @summary Derives a localized-friendly title from the risk kind, action and
 * target name, and assembles details from app, words and typed text.
 * @param {OpenSkyStep} step - step awaiting approval.
 * @param {object} [options] - preview context.
 * @param {string|null} [options.kind] - risk/effect kind.
 * @param {string} [options.name] - control name.
 * @param {string} [options.app] - application name.
 * @param {string} [options.words] - spoken command words.
 * @returns {ApprovalPreview} preview for the approval prompt.
 * @function approvalPreview
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function approvalPreview(
  step: OpenSkyStep,
  options: { kind?: string | null; name?: string; app?: string; words?: string } = {}
): ApprovalPreview {
  const kind = options.kind ?? "unknown";
  const action = step.action;
  let title = "Allow this action?";
  if (kind === "pay") title = "Pay for this?";
  else if (kind === "delete") title = "Delete this?";
  else if (kind === "send") title = "Send this?";
  else if (kind === "run") title = "Run this command?";
  else if (kind === "move") title = "Move or rename this?";
  else if (action === "record") title = "Record your screen?";
  else if (action === "copy_region") title = "Copy a picture of your screen?";
  else if (action === "type") title = "Type this?";
  else if (action === "press") title = `Press ${step.text ?? ""}?`;
  else if (options.name) title = `Click “${options.name}”?`;
  const detailsParts = [
    options.app ? `In ${options.app}.` : "",
    options.words ? `“${options.words}”` : "",
    action === "type" && step.text ? `“${step.text}”` : "",
  ].filter(Boolean);
  return {
    title,
    details: detailsParts.join("\n"),
    kind,
    ...(options.name ? { target: options.name } : {}),
    step,
  };
}

/**
 * @description Asserts that a step declares a valid effect.
 * @param {OpenSkyStep} step - step to check.
 * @returns {void}
 * @throws {Error} when `step.effect` is missing or not in the effect list.
 * @function assertStepEffect
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function assertStepEffect(step: OpenSkyStep): void {
  if (!isOpenSkyEffect(step.effect)) {
    throw new Error("Step effect is required and must be from the effect list.");
  }
}

/**
 * @description Normalizes an approval label for display.
 * @param {string} text - raw label text.
 * @returns {string} trimmed text without trailing punctuation.
 * @function approvalLabel
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function approvalLabel(text: string): string {
  return withoutTrailingPunctuation(text).trim();
}
