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
function compressibleType(response: ServerResponse): boolean {
  const type = headerText(response, "content-type").split(";", 1)[0].trim();
  if (type === "text/event-stream") return false;
  return (
    type.startsWith("text/") ||
    type.endsWith("+json") ||
    ["application/json", "application/javascript", "image/svg+xml"].includes(type)
  );
}

function addVary(response: ServerResponse): void {
  if (response.headersSent || !compressibleType(response)) return;
  const vary = [response.getHeader("vary") ?? []].flat().join(", ");
  const names = vary.toLowerCase().split(",").map((name) => name.trim());
  if (names.includes("*") || names.includes("accept-encoding")) return;
  response.setHeader("vary", vary ? `${vary}, Accept-Encoding` : "Accept-Encoding");
}

/**
 * @description Compress one answer with gzip when it is worth it
 * @summary Wraps `write` and `end` of the response. The body is compressed only
 * when it arrives whole in one `end(body)`, with 1 KiB or more, a text, JSON,
 * JavaScript or SVG type, and the request accepts `gzip`. A body sent in pieces
 * passes as it is, so every stream stays whole and no address is looked at.
 * Routes under `/sign-in` are left alone.
 *
 * Ceiling: a large file sent by a stream, or an answer whose `writeHead` ran
 * before `end`, is not made smaller.
 * @param {IncomingMessage} request the request being answered.
 * @param {ServerResponse} response its response, not yet written.
 * @param {Map<string, Buffer>} [cache] compressed bodies by `ETag`, only for
 * files that are the same for everybody.
 * @return {void}
 * @function compressResponse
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
  // While gzip runs the response still looks open: a second `end` or `write` is dropped.
  let ended = false;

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
      !compressibleType(response) ||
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
