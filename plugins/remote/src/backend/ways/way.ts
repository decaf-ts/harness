/**
 * @module harness-remote/backend/ways/way
 * @description What every way of reaching this computer gives to the remote service.
 */
import type { RemoteMissing } from "../../shared/contracts.js";

/** Headers a way may inspect for a visitor's address or display name. */
export type WayHeaders = Record<string, string | string[] | undefined>;

/** Whether a text is one lower-case DNS name, without scheme, port or path. */
export function isDnsName(value: string): boolean {
  if (typeof value !== "string" || value.length < 3 || value.length > 253) return false;
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value);
}

/** Read one header value from a request's headers. */
export function headerText(headers: WayHeaders, name: string): string {
  const value = headers[name];
  return Array.isArray(value) ? value.join(",") : (value ?? "");
}

/** What one way can inspect before any child starts. */
export interface WayInspection {
  /** What is missing, when the way cannot start. */
  readonly missing?: RemoteMissing;
  /** Host the entry accepts for this way. */
  readonly hostname?: string;
  /** Public port the host may carry, or 443 when the address has no port. */
  readonly publicPort?: number;
}

/** What the remote service asks a way to start. */
export interface WayStartRequest {
  readonly entryPort: number;
  readonly hostname?: string;
  readonly publicPort?: number;
  readonly signal?: AbortSignal;
}

/** Why a child ended; its output is already bounded. */
export interface WayExitInfo {
  readonly code: number | null;
  readonly signal: string | null;
  readonly output: string;
}

/** The foreground child of a way. */
export interface WayChild {
  readonly pid?: number;
  /** Ends the child and any resource this start created. */
  stop(): Promise<void>;
  /** Tells when the child ends by itself. */
  onExit(listener: (info: WayExitInfo) => void): () => void;
  /** The last useful line of its output, without secrets. */
  lastOutputLine(): string;
  /** Everything it wrote, bounded. */
  output(): string;
}

/** What the running way knows about a visitor for the sign-in routes. */
export interface WayVisitor {
  /** Address that may be shown to the owner, or null when unknown. */
  readonly address: string | null;
  /** Display identity, or null when the way proves none. */
  readonly identity: string | null;
  /** Key of the sign-in and waiting limits; never shown, admitted or logged. */
  readonly limitKey: string | null;
}

/** What a successful start gives. */
export interface WayStarted {
  readonly ok: true;
  readonly hostname: string;
  readonly publicPort: number;
  readonly address: string;
  readonly child: WayChild;
}

/** What a failed start gives: a reason the owner acts on. */
export interface WayNotStarted {
  readonly ok: false;
  readonly state: "missing" | "consent" | "failed";
  readonly missing?: RemoteMissing;
  readonly reason?: string;
}

export type WayStartResult = WayStarted | WayNotStarted;

/**
 * @description One way of reaching the entry from outside.
 * @summary The remote service builds a way from the settings in one place and
 * asks it for what it can do; nothing else chooses by the way's class.
 * @interface ConnectionWay
 * @category Plugins
 */
export interface ConnectionWay {
  /** Whether starting this way always needs the owner's acceptance. */
  readonly requiresAcceptance: boolean;
  /** Whether admitting a request to enter under this way needs the phone code. */
  readonly needsRequestCode: boolean;
  /** Reads what the way can do now, without starting a child. */
  inspect(entryPort: number): Promise<WayInspection>;
  /** Starts the way for the entry. */
  start(request: WayStartRequest): Promise<WayStartResult>;
  /** Hosts the entry answers for this way. */
  hosts(hostname: string, publicPort: number): readonly string[];
  /** The text used when the child ended without a useful line. */
  endedReason(info: WayExitInfo): string;
  /** Confirms the visitor's address for this request, or null when it cannot. */
  addressOf(headers: WayHeaders): Promise<string | null>;
  /** The display identity the way proves, or null. */
  identityOf(headers: WayHeaders): string | null;
  /** The key of the limits for this request; never a display value. */
  limitKeyOf(headers: WayHeaders): Promise<string | null>;
  /** What this way knows about a visitor, with one address lookup at most. */
  identify(headers: WayHeaders): Promise<WayVisitor>;
}
