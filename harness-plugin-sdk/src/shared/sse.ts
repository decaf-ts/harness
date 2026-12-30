/**
 * @module harness-plugin-sdk/shared/sse
 * @description Parser of one server-sent-events frame, for the client of any plugin.
 * @summary Browser and Node safe, with no dependency; published as
 * `@decaf-ts/harness-plugin-sdk/sse`.
 */

/**
 * @description One parsed server-sent-events frame.
 * @interface SseFrame
 * @category Plugins
 * @memberOf module:harness-plugin-sdk/shared/sse
 */
export interface SseFrame {
  event: string;
  data: Record<string, unknown>;
  id?: string;
}

/**
 * @description Parse one raw SSE chunk into an {@link SseFrame}.
 * @summary Honors the `event`, `data`, and `id` fields. A `data` payload that
 * is a JSON object is used directly; other JSON is wrapped as `{ value }`, and
 * non-JSON text is preserved as `{ value }`.
 * @param {string} raw - the chunk between two blank-line separators.
 * @return {SseFrame|null} the frame, or `null` when it carries no data.
 * @function parseSseChunk
 * @category Plugins
 * @memberOf module:harness-plugin-sdk/shared/sse
 */
export function parseSseChunk(raw: string): SseFrame | null {
  const lines = raw.split(/\r?\n/u);
  let event = 'message';
  let id: string | undefined;
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    const separator = line.indexOf(':');
    const field = separator >= 0 ? line.slice(0, separator) : line;
    const value = separator >= 0 ? line.slice(separator + 1).replace(/^ /u, '') : '';
    if (field === 'event') event = value;
    else if (field === 'data') dataLines.push(value);
    else if (field === 'id' && value.length > 0) id = value;
  }
  if (dataLines.length === 0) return null;
  const payload = dataLines.join('\n');
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(payload);
    data =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : { value: parsed };
  } catch {
    data = { value: payload };
  }
  return id === undefined ? { event, data } : { event, data, id };
}

