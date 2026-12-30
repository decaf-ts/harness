/**
 * @module harness-workspaces/ui/helpers/workspace-browser
 * @description Small browser and error helpers shared by the Workspace services.
 * @summary Keeps the storage access safe when the browser refuses it, generates ids for new
 * conversations and reads a message out of an unknown rejection.
 */

/**
 * @description The browser localStorage, or `null` when access is refused
 * @summary A private mode or sandbox may throw while the storage is read; callers keep working in memory.
 * @return {Storage | null} the storage, or `null`.
 */
export function localStorageOrNull(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @description The browser sessionStorage, or `null` when access is refused
 * @summary A private mode or sandbox may throw while the storage is read; callers keep working in memory.
 * @return {Storage | null} the storage, or `null`.
 */
export function sessionStorageOrNull(): Storage | null {
  try {
    return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * @description Generates a fresh session id for a new conversation
 * @return {string} a UUID, or a timestamped fallback when the browser has no `randomUUID`.
 */
export function freshSessionId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') return cryptoRef.randomUUID();
  return `agent-chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * @description Extracts a readable message from an unknown rejection
 * @param {unknown} error - the rejection.
 * @return {string} its message, a string form, or `String(error)`.
 */
export function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim().length > 0) return message;
  }
  return String(error);
}
