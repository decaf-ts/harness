/**
 * @description Symbol under which an admitted remote visitor travels on a request's headers
 * @summary A symbol cannot be sent by a client over HTTP and it follows every copy made
 * with object spread, so only the remote entry can mark a request as admitted.
 * @type {symbol}
 * @const REMOTE_VISITOR
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const REMOTE_VISITOR = Symbol.for("decaf.harness.remote-visitor");

/**
 * @description Symbol marking a request that came through the remote entry
 * @summary Set on requests the entry forwards before admission (a preview request
 * with its ticket); guards use it to know that the entry already judged the
 * `Host` and `Origin`, never as a sign-in.
 * @type {symbol}
 * @const REMOTE_ENTRY
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const REMOTE_ENTRY = Symbol.for("decaf.harness.remote-entry");

/**
 * @description Symbol under which the session key of a signed-in request travels
 * @summary Set only by the account gate of the server, never accepted from the
 * network or set for a request forwarded by the remote entry. A symbol cannot be
 * sent by a client over HTTP and it follows every copy made with object spread.
 * @type {symbol}
 * @const SIGNED_IN
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export const SIGNED_IN = Symbol.for("decaf.harness.signed-in");

/** How much an admitted device may do: as the person at the computer, or the restricted device rules. */
export const REMOTE_ACCESSES = ["full", "limited"] as const;

/** Access choice of an admitted device. */
export type RemoteAccess = (typeof REMOTE_ACCESSES)[number];

/**
 * @description A device admitted by the owner, carried by every request it sends through the entry
 * @interface RemoteVisitor
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface RemoteVisitor {
  /** Stable id of the admitted device row. */
  readonly id: string;
  /** Name the owner saw when admitting the device. */
  readonly label: string;
  /** Whether the device may use terminal and job routes (when access is limited). */
  readonly terminal: boolean;
  /**
   * How much this device may do, read once from the owner's setting where the
   * visitor is admitted at the door. Missing on an old value reads as limited.
   */
  readonly access?: RemoteAccess;
}

/**
 * @description Access of an admitted visitor
 * @summary The one place every guard asks how much a visitor may do. A value
 * without access reads as limited, so a stale object never gains full access.
 * @param {{ readonly access?: RemoteAccess } | undefined} visitor - the admitted visitor.
 * @return {RemoteAccess} `full` or `limited`.
 * @function remoteAccessOf
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function remoteAccessOf(
  visitor: { readonly access?: RemoteAccess } | undefined
): RemoteAccess {
  return visitor?.access === "full" ? "full" : "limited";
}

/**
 * @description Whether a visitor is under the limited device rules
 * @param {RemoteVisitor | undefined} visitor - the admitted visitor.
 * @return {boolean} true only for an admitted visitor whose access is limited.
 * @function remoteVisitorIsLimited
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function remoteVisitorIsLimited(visitor: RemoteVisitor | undefined): boolean {
  return visitor !== undefined && remoteAccessOf(visitor) === "limited";
}

/**
 * @description Request-shaped value a visitor lookup reads
 * @summary Any object with a `headers` record: a Node request, a Nest host object,
 * or `{ headers }` written by hand.
 * @interface RemoteVisitorRequest
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export interface RemoteVisitorRequest {
  readonly headers?: object;
}

/**
 * @description Read the admitted visitor of a request
 * @summary Returns `undefined` when the request did not come through the remote
 * entry with a valid device, whatever headers the client sent: a symbol cannot
 * be forged over the network.
 * @param {RemoteVisitorRequest} [request] The request or `{ headers }` carrier.
 * @return {RemoteVisitor | undefined} the visitor when the entry admitted the request.
 * @function remoteVisitorOf
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function remoteVisitorOf(
  request: RemoteVisitorRequest | undefined
): RemoteVisitor | undefined {
  const headers = request?.headers;
  if (!headers) return undefined;
  const visitor = (headers as Record<PropertyKey, unknown>)[REMOTE_VISITOR];
  return visitor && typeof visitor === "object"
    ? (visitor as RemoteVisitor)
    : undefined;
}

/**
 * @description Mark a request's headers with the admitted visitor
 * @summary The entry calls it before forwarding the request to the application;
 * a copy of the headers made with spread keeps the mark.
 * @param {Record<string | symbol, unknown>} headers The request headers object.
 * @param {RemoteVisitor} visitor The admitted visitor.
 * @return {Record<string | symbol, unknown>} the same headers object.
 * @function withRemoteVisitor
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function withRemoteVisitor<T extends object>(
  headers: T,
  visitor: RemoteVisitor
): T {
  Object.defineProperty(headers, REMOTE_VISITOR, {
    value: visitor,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  return headers;
}

/**
 * @description Mark a request's headers as forwarded by the remote entry
 * @param {Record<string | symbol, unknown>} headers The request headers object.
 * @return {Record<string | symbol, unknown>} the same headers object.
 * @function markRemoteEntry
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function markRemoteEntry<T extends object>(
  headers: T
): T {
  Object.defineProperty(headers, REMOTE_ENTRY, {
    value: true,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  return headers;
}

/**
 * @description Whether a request was forwarded by the remote entry
 * @summary True for a request the entry judged and forwarded, with or without an
 * admitted visitor. A client cannot set it.
 * @param {RemoteVisitorRequest} [request] The request or `{ headers }` carrier.
 * @return {boolean} true when the entry forwarded the request.
 * @function isRemoteEntryRequest
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function isRemoteEntryRequest(
  request: RemoteVisitorRequest | undefined
): boolean {
  const headers = request?.headers;
  if (!headers) return false;
  return (headers as Record<PropertyKey, unknown>)[REMOTE_ENTRY] === true;
}

/**
 * @description Mark a request's headers as signed in with an account session
 * @summary Only the account gate of the server calls it, after the session of
 * the account was found valid. Never for a request forwarded by the remote entry.
 * @param {T} headers The request headers object.
 * @param {string} sessionKey The key of the account session row (`sha256(token)`).
 * @return {T} the same headers object.
 * @function withSignedIn
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function withSignedIn<T extends object>(
  headers: T,
  sessionKey: string
): T {
  Object.defineProperty(headers, SIGNED_IN, {
    value: sessionKey,
    enumerable: true,
    configurable: true,
    writable: true,
  });
  return headers;
}

/**
 * @description Read the session key of a signed-in request
 * @param {RemoteVisitorRequest} [request] The request or `{ headers }` carrier.
 * @return {string | undefined} the session key, or `undefined` when not signed in.
 * @function signedInSessionOf
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function signedInSessionOf(
  request: RemoteVisitorRequest | undefined
): string | undefined {
  const headers = request?.headers;
  if (!headers) return undefined;
  const value = (headers as Record<PropertyKey, unknown>)[SIGNED_IN];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * @description Whether a request carries the signed-in mark of the account gate
 * @param {RemoteVisitorRequest} [request] The request or `{ headers }` carrier.
 * @return {boolean} true when an account gate marked the request.
 * @function isSignedIn
 * @memberOf module:harness-plugin-sdk
 * @category Plugins
 */
export function isSignedIn(request: RemoteVisitorRequest | undefined): boolean {
  return signedInSessionOf(request) !== undefined;
}
