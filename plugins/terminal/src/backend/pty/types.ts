/**
 * Terminal-plugin PTY parity contract.
 *
 * These shapes mirror the upstream terminal controller frame vocabulary
 * (`snapshot` / `output` / `state` / `ack`) while staying structural so the
 * plugin can consume the packaged `@decaf-ts/integrations` PTY registry without
 * importing its concrete classes at build time.
 */

/** Normalized session status exposed to controllers and tests. */
export type TerminalPtyStatus =
  | { kind: "running"; state: "running" }
  | {
      kind: "exited";
      state: "exited" | "failed";
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    };

/** Owner-visible session metadata carried by snapshot and state frames. */
export interface TerminalPtyInfo {
  sessionId: string;
  type: string;
  name?: string;
  pid?: number;
  status: TerminalPtyStatus;
}

/** Initial/reconnect frame: a complete bounded screen. */
export interface TerminalPtySnapshotFrame {
  type: "snapshot";
  sequence: number;
  screen: string;
  lines: readonly string[];
  totalLines: number;
  info: TerminalPtyInfo;
  writable: boolean;
  motd?: string;
}

/** Incremental/scrollback output frame. */
export interface TerminalPtyOutputFrame {
  type: "output";
  sequence: number;
  sessionId: string;
  text: string;
  totalLines: number;
  lineBegin: number;
  lineEnd: number;
  truncated: boolean;
}

/** Metadata/state frame. */
export interface TerminalPtyStateFrame {
  type: "state";
  info: TerminalPtyInfo;
  writable: boolean;
}

/** Ordered command acknowledgement. */
export interface TerminalPtyAckFrame {
  type: "ack";
  sessionId: string;
  accepted: boolean;
  signal?: string;
  targetPgid?: number;
}

/** Spawn request accepted by the PTY parity service. */
export interface TerminalPtySpawnRequest {
  type?: string;
  name?: string;
  argv?: readonly string[];
  cwd?: string;
  rows?: number;
  cols?: number;
  scrollbackLines?: number;
  pollIntervalMs?: number;
  idleSilenceMs?: number;
  timeoutMs?: number;
  graceMs?: number;
}

/** Structural runtime the plugin needs from the packaged PTY registry. */
export interface TerminalPtyRuntime {
  spawn(
    owner: string,
    request: TerminalPtySpawnRequest
  ): Promise<{
    sessionId: string;
    name?: string;
    type: string;
    pid?: number;
    status: { kind: "running" } | {
      kind: "exited";
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    };
    motd?: string;
  }>;
  list(owner: string): Array<{
    sessionId: string;
    name?: string;
    type: string;
    pid?: number;
    status: { kind: "running" } | {
      kind: "exited";
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    };
  }>;
  write(owner: string, id: string, text: string): Promise<void> | void;
  send?(
    owner: string,
    id: string,
    request: {
      text: string;
      submit?: boolean;
      timeoutMs?: number;
      signal?: AbortSignal;
    }
  ): Promise<{
    delta: string;
    viewport: string;
    waitReason: string;
    status: { kind: "running" } | {
      kind: "exited";
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    };
    truncated: boolean;
  }>;
  read(
    owner: string,
    id: string,
    request?: { offset?: number; count?: number; maxBytes?: number }
  ): {
    text: string;
    totalLines: number;
    lineBegin: number;
    lineEnd: number;
    truncated: boolean;
  };
  screen(owner: string, id: string): {
    lines: readonly string[];
    screen: string;
    totalLines: number;
    sequence: number;
    status: { kind: "running" } | {
      kind: "exited";
      exitCode: number | null;
      signal: NodeJS.Signals | null;
    };
  };
  signal(
    owner: string,
    id: string,
    signal: string
  ): Promise<{ delivered: true; targetPgid?: number }> | {
    delivered: true;
    targetPgid?: number;
  };
  kill(owner: string, id: string, reason?: string): Promise<boolean> | boolean;
  resize(owner: string, id: string, cols: number, rows: number): void;
  hasOwnerActivity?(owner: string): boolean;
  dispose?(): Promise<void>;
}

/** Lazy runtime loader seam used by tests to inject the working-tree registry. */
export type TerminalPtyRuntimeLoader = () => Promise<TerminalPtyRuntime>;
