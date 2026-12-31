/**
 * @module shared/workflowGate
 * @description The one rule deciding which decisions a human gate offers and which of them approve.
 * @summary Framework-free: the executor, the workflow service and the studio-workflows screen
 * call it so the gate's waiting count and the screen's disabled button agree on the same list.
 */
/** Options a human gate offers when `config.options` is absent. */
export const DEFAULT_GATE_OPTIONS = ["approve", "reject"] as const;

const APPROVE_WORDS: readonly string[] = [
  "approve",
  "approved",
  "yes",
  "y",
  "true",
  "ok",
  "okay",
];

/**
 * @description The decisions offered by a human gate block
 * @param {{ options?: unknown[] } | undefined} block - the gate block, or nothing.
 * @return {string[]} the options as text, `approve` and `reject` when absent or empty.
 * @function gateOptionsOf
 * @category Workflow
 * @memberOf module:shared/workflowGate
 */
export function gateOptionsOf(
  block: { options?: unknown[] } | undefined
): string[] {
  return Array.isArray(block?.options) && block.options.length
    ? block.options.map((entry) => String(entry))
    : [...DEFAULT_GATE_OPTIONS];
}

/**
 * @description Whether a gate decision approves the gate
 * @summary The decision must be one of the options the gate offers and its lowercase text
 * must be an approval word.
 * @param {readonly string[]} options - the options the gate offers.
 * @param {string} decision - the decision chosen.
 * @return {boolean} `true` when the decision approves the gate.
 * @function isApprovedGateDecision
 * @category Workflow
 * @memberOf module:shared/workflowGate
 */
export function isApprovedGateDecision(
  options: readonly string[],
  decision: string
): boolean {
  const normalized = decision.trim().toLowerCase();
  const offered = (options.length ? options : DEFAULT_GATE_OPTIONS).map(
    (entry) => String(entry).trim().toLowerCase()
  );
  return offered.includes(normalized) && APPROVE_WORDS.includes(normalized);
}
