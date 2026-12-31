import type { AgentChatMessageAuthor } from './types.js';

/**
 * @description Reads the agent that wrote an assistant message from a durable event `source` or a live envelope `author`
 * @summary Accepts the two shapes the server and the envelope carry: a durable `source` with `kind: "agent"` and `agentProfileId`, or an already-shaped `author` with `id`. A record with another `kind`, a missing id or name, or a non-object gives `undefined`.
 * @param {unknown} value - the `source` or `author` record to read.
 * @returns {AgentChatMessageAuthor | undefined} the agent author, or `undefined` when the record does not name an agent.
 */
export function agentAuthorOf(value: unknown): AgentChatMessageAuthor | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (record['kind'] !== undefined && record['kind'] !== 'agent') return undefined;
  const id = nonEmptyString(record['id']) ?? nonEmptyString(record['agentProfileId']);
  const name = nonEmptyString(record['name']);
  if (id === undefined || name === undefined) return undefined;
  const taskId = nonEmptyString(record['taskId']);
  return { id, name, ...(taskId !== undefined ? { taskId } : {}) };
}

/** Reads a non-empty string member from a record, otherwise `undefined`. */
function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
