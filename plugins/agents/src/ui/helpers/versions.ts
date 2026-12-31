/**
 * @module harness-agents/ui/helpers/versions
 * @description The text of what an agent is, for the difference between a published version and the draft.
 */
import type { AgentProfileSnapshot, AgentProfileView } from "@decaf-ts/harness/shared";

/** Gives the readable name of a translation key, with its params. */
export type VersionLabel = (key: string, params?: Record<string, unknown>) => string;

/** Fields of the content of an agent, in the order the difference shows them. */
const FIELDS: readonly (readonly [string, string])[] = [
  ["name", "agents.field.name"],
  ["role", "agents.field.role"],
  ["department", "agents.field.department"],
  ["description", "agents.field.description"],
  ["persona", "agents.field.persona"],
  ["replyStyle", "agents.field.replyStyle"],
  ["provider", "agents.model.provider"],
  ["model", "agents.model.model"],
  ["cheapProvider", "agents.reserves.cheapProvider"],
  ["cheapModel", "agents.reserves.cheapModel"],
  ["fallbackProvider", "agents.reserves.fallbackProvider"],
  ["fallbackModel", "agents.reserves.fallbackModel"],
  ["reasoningEffort", "agents.model.effort"],
  ["maxTokens", "agents.model.maxTokens"],
  ["toolsMode", "agents.picker.mode"],
  ["tools", "agents.use.tools"],
  ["skills", "agents.use.skills"],
  ["approvalMode", "agents.field.approvalMode"],
  ["useMemory", "agents.field.useMemory"],
  ["projectInstructions", "agents.field.projectInstructions"],
  ["askCode", "agents.field.askCode"],
  ["instructionsFolder", "agents.field.instructionsFolder"],
  ["instructionsFile", "agents.field.instructionsFile"],
  ["memory", "agents.field.memory"],
  ["handoff", "agents.field.handoff"],
  ["rules", "agents.field.rules"],
];

/** Text of a value for the difference: lists joined, booleans in words, absent left out. */
function valueText(value: unknown, label: VersionLabel): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return label(value ? "agents.value.yes" : "agents.value.no");
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return Object.entries(record)
      .flatMap(([key, entry]) =>
        Array.isArray(entry) && entry.length ? [`${key}: ${entry.map(String).join(", ")}`] : []
      )
      .join("; ");
  }
  return String(value);
}

/**
 * @description Text of the content of an agent, one line for each field it holds
 * @summary Used on both sides of the difference of the versions window: the snapshot of a version
 * and the draft on screen.
 * @param {AgentProfileSnapshot | AgentProfileView} value - the agent content.
 * @param {VersionLabel} label - turns a translation key with its params into words.
 * @return {string} one line for each field, in the fixed order.
 * @function profileText
 */
export function profileText(value: AgentProfileSnapshot | AgentProfileView, label: VersionLabel): string {
  const record = value as unknown as Record<string, unknown>;
  return FIELDS.flatMap(([field, key]) => {
    const text = valueText(record[field], label);
    return text ? [`${label(key)}: ${text}`] : [];
  }).join("\n");
}
