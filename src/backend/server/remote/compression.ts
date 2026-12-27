/**
 * @module harness/server/remote/compression
 * @summary Makes the answers a device receives through the remote entry smaller.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { gzip } from "node:zlib";

/** Below this size gzip saves too little to be worth it. */
const MIN_BYTES = 1024;

/** Whether `Accept-Encoding` takes `gzip`: its own `q` wins over the one of `*`. */
function acceptsGzip(header: string | undefined): boolean {
  const quality = new Map<string, number>();
  for (const item of (header ?? "").toLowerCase().split(",")) {
    const [name, ...params] = item.split(";").map((part) => part.trim());
    const q = params.find((param) => param.startsWith("q="));
    quality.set(name, q ? Number(q.slice(2)) : 1);
  }
  return (quality.get("gzip") ?? quality.get("*") ?? 0) > 0;
}

function headerText(response: ServerResponse, name: string): string {
  return String(response.getHeader(name) ?? "").toLowerCase();
}

/** Text (never an event stream), JSON, JavaScript or SVG. */
function compressibleType(contentType: string): boolean {
  const type = contentType.split(";", 1)[0].trim().toLowerCase();
  if (type === "text/event-stream") return false;
  return (
    type.startsWith("text/") ||
    type.endsWith("+json") ||
    ["application/json", "application/javascript", "image/svg+xml"].includes(type)
  );
}

function addVary(response: ServerResponse): void {
  if (response.headersSent || !compressibleType(headerText(response, "content-type"))) return;
  const vary = [response.getHeader("vary") ?? []].flat().join(", ");
  const names = vary.toLowerCase().split(",").map((name) => name.trim());
  if (names.includes("*") || names.includes("accept-encoding")) return;
  response.setHeader("vary", vary ? `${vary}, Accept-Encoding` : "Accept-Encoding");
}

/**
 * @description Compress one answer with gzip when it is worth it
 * @summary Wraps `writeHead`, `write` and `end` of the response. A `writeHead`
 * that announces the type and length of a whole body only sets the headers, so
 * that `end` can still change them; they leave with the first bytes. The body is compressed only
 * when it arrives whole in one `end(body)`, with 1 KiB or more, a text, JSON,
 * JavaScript or SVG type, and the request accepts `gzip`. A body sent in pieces
 * passes as it is, so every stream stays whole and no address is looked at.
 * Routes under `/sign-in` are left alone.
 *
 * Ceiling: a large file sent by a stream is not made smaller.
 * @param {IncomingMessage} request the request being answered.
 * @param {ServerResponse} response its response, not yet written.
 * @param {Map<string, Buffer>} [cache] compressed bodies by `ETag`, only for
 * files that are the same for everybody.
 * @return {void}
 * @function compressResponse
 * @mermaid
 * sequenceDiagram
 *   participant App
 *   participant Response
 *   participant Gzip
 *   App->>Response: end(body)
 *   alt worth compressing and accepted
 *     Response->>Gzip: body
 *     Gzip-->>Response: smaller body, new headers
 *   else
 *     Response->>Response: send as it is
 *   end
 * @memberOf module:harness/server/remote/compression
 * @category Server
 */
export function compressResponse(
  request: IncomingMessage,
  response: ServerResponse,
  cache?: Map<string, Buffer>
): void {
  if (/^\/sign-in([/?]|$)/.test(request.url ?? "")) return;
  const write = response.write.bind(response) as (...args: any[]) => boolean;
  const end = response.end.bind(response) as (...args: any[]) => ServerResponse;
  const writeHead = response.writeHead.bind(response) as (...args: any[]) => ServerResponse;
  // While gzip runs the response still looks open: a second `end` or `write` is dropped.
  let ended = false;

  response.writeHead = ((...args: any[]): ServerResponse => {
    const [status, headers] = args;
    // Node's own call, when the first bytes leave, has no headers and passes.
    if (args.length === 2 && typeof headers === "object" && headers && !Array.isArray(headers)) {
      const named = Object.fromEntries(
        Object.entries(headers as Record<string, string>).map(([name, value]) => [name.toLowerCase(), value])
      );
      if (named["content-length"] !== undefined && compressibleType(String(named["content-type"] ?? ""))) {
        response.statusCode = status;
        for (const [name, value] of Object.entries(named)) response.setHeader(name, value);
        return response;
      }
    }
    return writeHead(...args);
  }) as ServerResponse["writeHead"];

  response.write = ((...args: any[]): boolean => {
    if (ended) return false;
    addVary(response);
    return write(...args);
  }) as ServerResponse["write"];

  response.end = ((...args: any[]): ServerResponse => {
    if (ended) return response;
    const [chunk, encoding] = args;
    const status = response.statusCode;
    addVary(response);
    if (
      response.headersSent ||
      !(typeof chunk === "string" || chunk instanceof Uint8Array) ||
      request.method === "HEAD" ||
      [204, 206, 304].includes(status) ||
      !compressibleType(headerText(response, "content-type")) ||
      response.hasHeader("content-encoding") ||
      response.hasHeader("content-range") ||
      headerText(response, "cache-control").includes("no-transform") ||
      !acceptsGzip(String(request.headers["accept-encoding"] ?? ""))
    ) {
      return end(...args);
    }
    const body =
      typeof chunk === "string"
        ? Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8")
        : Buffer.from(chunk);
    if (body.byteLength < MIN_BYTES) return end(...args);

    ended = true;
    const callback = args.find((arg) => typeof arg === "function");
    const etag = response.getHeader("etag");
    const send = (compressed: Buffer): void => {
      // The client left, or the device was put out, while the body was compressed.
      if (response.destroyed) return;
      response.setHeader("content-encoding", "gzip");
      response.setHeader("content-length", compressed.byteLength);
      if (typeof etag === "string" && !etag.startsWith("W/")) {
        response.setHeader("etag", `W/${etag}`);
      }
      end(compressed, callback);
    };
    const key = typeof etag === "string" ? etag : undefined;
    const kept = key ? cache?.get(key) : undefined;
    if (kept) send(kept);
    else {
      gzip(body, (error, compressed) => {
        if (error) {
          if (!response.destroyed) end(...args);
          return;
        }
        if (key) cache?.set(key, compressed);
        send(compressed);
      });
    }
    return response;
  }) as ServerResponse["end"];
}
