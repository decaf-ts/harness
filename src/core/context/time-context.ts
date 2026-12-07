import type { SessionLogService } from "../session/SessionLogService";
import type { TimeContext } from "./types";

export interface TimeContextServiceOptions {
  sessions: Pick<SessionLogService, "getSession">;
  timeZone?: string;
  now?: () => number;
}

export function resolveTimeZone(explicit?: string): string {
  if (typeof explicit === "string" && explicit.trim().length > 0) {
    return explicit.trim();
  }
  const envZone =
    typeof process !== "undefined" && process.env
      ? process.env.TZ
      : undefined;
  if (typeof envZone === "string" && envZone.trim().length > 0) {
    return envZone.trim();
  }
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof zone === "string" && zone.length > 0) return zone;
  } catch {
    return "UTC";
  }
  return "UTC";
}

function parseOffsetName(name: string): number | undefined {
  const match = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!match) return undefined;
  const sign = match[1] === "-" ? -1 : 1;
  const hours = Number(match[2]);
  const minutes = Number(match[3] ?? "0");
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return undefined;
  return sign * (hours * 60 + minutes);
}

export function offsetMinutesFor(timestamp: number, timeZone: string): number {
  const date = new Date(timestamp);
  for (const style of ["longOffset", "shortOffset"] as const) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        timeZoneName: style,
      }).formatToParts(date);
      const name = parts.find((part) => part.type === "timeZoneName")?.value;
      if (!name) continue;
      const offset = parseOffsetName(name);
      if (offset !== undefined) return offset;
      return 0;
    } catch {
      continue;
    }
  }
  return 0;
}

export function formatOffset(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes === 0) return "UTC+00:00";
  const sign = minutes < 0 ? "-" : "+";
  const absolute = Math.abs(minutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const remainder = String(absolute % 60).padStart(2, "0");
  return `UTC${sign}${hours}:${remainder}`;
}

function formatDuration(milliseconds: number): string {
  const safe = Math.max(0, Math.floor(milliseconds));
  const seconds = Math.floor(safe / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

export function formatTimeContext(context: TimeContext, at: number): string {
  return [
    `Session time context (session ${context.sessionId})`,
    `Started: ${context.isoTimestamp} (${context.timeZone}, ${formatOffset(
      context.offsetMinutes
    )})`,
    `Elapsed: ${formatDuration(at - context.timestamp)}`,
  ].join("\n");
}

export class TimeContextService {
  private readonly sessions: Pick<SessionLogService, "getSession">;
  private readonly now: () => number;
  private readonly cache = new Map<string, TimeContext>();
  readonly timeZone: string;

  constructor(options: TimeContextServiceOptions) {
    this.sessions = options.sessions;
    this.now = options.now ?? Date.now;
    this.timeZone = resolveTimeZone(options.timeZone);
  }

  build(sessionId: string, timestamp: number): TimeContext {
    return {
      sessionId,
      timestamp,
      isoTimestamp: new Date(timestamp).toISOString(),
      timeZone: this.timeZone,
      offsetMinutes: offsetMinutesFor(timestamp, this.timeZone),
    };
  }

  async resolve(sessionId: string): Promise<TimeContext> {
    const cached = this.cache.get(sessionId);
    if (cached) return cached;
    let timestamp = Math.floor(this.now());
    try {
      const session = await this.sessions.getSession(sessionId);
      const created = new Date(session.createdAt).getTime();
      if (Number.isFinite(created) && created > 0) timestamp = created;
    } catch {
      timestamp = Math.floor(this.now());
    }
    const context = this.build(sessionId, timestamp);
    this.cache.set(sessionId, context);
    return context;
  }

  prime(context: TimeContext): void {
    this.cache.set(context.sessionId, { ...context });
  }

  peek(sessionId: string | undefined): TimeContext | undefined {
    if (!sessionId) return undefined;
    return this.cache.get(sessionId);
  }

  render(context: TimeContext, at: number = this.now()): string {
    return formatTimeContext(context, at);
  }

  clear(): void {
    this.cache.clear();
  }
}
