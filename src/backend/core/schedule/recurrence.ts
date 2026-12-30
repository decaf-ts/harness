/**
 * Pure recurrence arithmetic for schedules.
 *
 * All timing evaluation is side-effect free: the caller supplies the reference
 * instant, and an explicit IANA time zone drives every wall-clock computation.
 * The module owns Cron parsing, time-of-day parsing, time-zone conversion and
 * bounded forward/backward occurrence search. Nothing here reads the clock or
 * touches persistence, so it is safe to unit test in isolation.
 */

import { ScheduleError } from "./errors";
import type { ScheduleTiming } from "./types";

const MAX_SEARCH_DAYS = 3_650;
const formatterCache = new Map<string, Intl.DateTimeFormat>();

/** Wall-clock parts in a named zone. */
export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
}

/** Parsed canonical wall-clock time. */
interface TimeOfDay {
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  canonical: string;
}

/** A parsed five-field Cron expression. */
interface ParsedCron {
  minutes: Set<number>;
  hours: Set<number>;
  daysOfMonth: Set<number>;
  months: Set<number>;
  daysOfWeek: Set<number>;
  dayOfMonthRestricted: boolean;
  dayOfWeekRestricted: boolean;
}

/**
 * Return `true` when `zone` is an IANA zone `Intl` accepts.
 *
 * @param {unknown} zone - the time-zone identifier to validate.
 * @return {boolean} whether the zone is valid.
 */
export function isValidTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || zone.trim().length === 0) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

function fail(message: string): never {
  throw new ScheduleError(message, "SCHEDULE_INVALID_TIMING");
}

function integer(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    fail(`${field} must be a finite number`);
  }
  if (!Number.isSafeInteger(Math.trunc(value) as number)) {
    fail(`${field} must be a safe integer`);
  }
  return Math.trunc(value);
}

function positiveInteger(value: unknown, field: string): number {
  const resolved = integer(value, field);
  if (resolved < 1) fail(`${field} must be a positive integer`);
  return resolved;
}

/** Canonicalize an `HH:mm`/`HH:mm:ss`/`HH:mm:ss.SSS` wall-clock time. */
export function parseTimeOfDay(value: unknown): TimeOfDay {
  if (typeof value !== "string") fail("time must be an HH:mm[:ss[.SSS]] string");
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(
    value.trim()
  );
  if (!match) fail("time must be an HH:mm[:ss[.SSS]] string");
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] ?? "0");
  const millisecond = Number((match[4] ?? "0").padEnd(3, "0"));
  if (hour > 23) fail("time hour must be 00 through 23");
  if (minute > 59) fail("time minute must be 00 through 59");
  if (second > 59) fail("time second must be 00 through 59");
  const canonical = `${pad2(hour)}:${pad2(minute)}:${pad2(second)}`;
  return { hour, minute, second, millisecond, canonical };
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatter(zone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(zone);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  formatterCache.set(zone, created);
  return created;
}

/** Split one epoch instant into wall-clock parts in `zone`. */
export function localParts(timestamp: number, zone: string): ZonedParts {
  const parts = formatter(zone).formatToParts(new Date(timestamp));
  const record: Record<string, number> = {};
  for (const part of parts) {
    if (part.type === "literal") continue;
    const value = Number(part.value);
    if (Number.isFinite(value)) record[part.type] = value;
  }
  return {
    year: record.year,
    month: record.month,
    day: record.day,
    hour: record.hour,
    minute: record.minute,
    second: record.second,
    millisecond: modulo(timestamp, 1000),
  };
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

function offsetMs(timestamp: number, zone: string): number {
  const parts = localParts(timestamp, zone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    parts.millisecond
  );
  return asUtc - timestamp;
}

/**
 * Convert a wall-clock reading in `zone` into an epoch instant.
 *
 * Iterates the zone offset until stable so daylight-saving transitions and
 * non-hour offsets resolve correctly. A wall-clock reading that does not exist
 * (the spring-forward gap) still yields the instant the zone maps it to; callers
 * that need an existing reading compare {@link localParts} against the request.
 */
export function wallClockToEpoch(
  zone: string,
  parts: Omit<ZonedParts, "millisecond"> & { millisecond?: number }
): number {
  const millisecond = parts.millisecond ?? 0;
  const guess = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    millisecond
  );
  let candidate = guess;
  for (let index = 0; index < 4; index += 1) {
    const next = guess - offsetMs(candidate, zone);
    if (next === candidate) break;
    candidate = next;
  }
  return candidate;
}

function wallMatches(
  timestamp: number,
  zone: string,
  expected: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
    second: number;
  }
): boolean {
  const actual = localParts(timestamp, zone);
  return (
    actual.year === expected.year &&
    actual.month === expected.month &&
    actual.day === expected.day &&
    actual.hour === expected.hour &&
    actual.minute === expected.minute &&
    actual.second === expected.second
  );
}

function addDays(
  year: number,
  month: number,
  day: number,
  offset: number
): { year: number; month: number; day: number } {
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function isoWeekday(date: {
  year: number;
  month: number;
  day: number;
}): number {
  const jsDay = new Date(
    Date.UTC(date.year, date.month - 1, date.day)
  ).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

function parseCronField(
  field: string,
  min: number,
  max: number,
  label: string
): { values: Set<number>; all: boolean } {
  const raw = field.trim();
  if (raw.length === 0) fail(`cron ${label} field is empty`);
  if (raw === "*" || raw === "?") {
    const values = new Set<number>();
    for (let value = min; value <= max; value += 1) values.add(value);
    return { values, all: true };
  }
  const values = new Set<number>();
  for (const group of raw.split(",")) {
    const [rangePart, stepPart, ...rest] = group.split("/");
    if (rest.length > 0) fail(`cron ${label} field "${group}" is invalid`);
    let step = 1;
    if (stepPart !== undefined) {
      step = Number(stepPart);
      if (!Number.isInteger(step) || step < 1) {
        fail(`cron ${label} field step must be a positive integer`);
      }
    }
    let start: number;
    let end: number;
    if (rangePart === "*" || rangePart === "?") {
      start = min;
      end = max;
    } else if (rangePart.includes("-")) {
      const [left, right, ...extra] = rangePart.split("-");
      if (extra.length > 0) fail(`cron ${label} field "${group}" is invalid`);
      start = Number(left);
      end = Number(right);
    } else {
      start = Number(rangePart);
      end = stepPart === undefined ? start : max;
    }
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < min ||
      end > max ||
      start > end
    ) {
      fail(`cron ${label} field "${group}" is out of range ${min}-${max}`);
    }
    for (let value = start; value <= end; value += step) values.add(value);
  }
  return { values, all: false };
}

/** Parse and validate a five-field Cron expression. */
export function parseCron(expression: unknown): ParsedCron {
  if (typeof expression !== "string") {
    fail("cron expression must be a string of five fields");
  }
  const fields = expression.trim().split(/\s+/u);
  if (fields.length !== 5) {
    fail("cron expression must have exactly five fields");
  }
  const minutes = parseCronField(fields[0], 0, 59, "minute");
  const hours = parseCronField(fields[1], 0, 23, "hour");
  const daysOfMonth = parseCronField(fields[2], 1, 31, "day-of-month");
  const months = parseCronField(fields[3], 1, 12, "month");
  const daysOfWeek = parseCronField(fields[4], 0, 7, "day-of-week");
  return {
    minutes: minutes.values,
    hours: hours.values,
    daysOfMonth: daysOfMonth.values,
    months: months.values,
    daysOfWeek: daysOfWeek.values,
    dayOfMonthRestricted: !daysOfMonth.all,
    dayOfWeekRestricted: !daysOfWeek.all,
  };
}

/** Canonicalize a Cron expression to single-space separated fields. */
export function canonicalCron(expression: unknown): string {
  parseCron(expression);
  return String(expression).trim().split(/\s+/u).join(" ");
}

function cronDayMatches(
  cron: ParsedCron,
  date: { year: number; month: number; day: number }
): boolean {
  if (!cron.months.has(date.month)) return false;
  const domMatch = cron.daysOfMonth.has(date.day);
  const weekday = isoWeekday(date);
  const sundayAsSeven = weekday === 7;
  const dowMatch =
    cron.daysOfWeek.has(weekday) ||
    (sundayAsSeven && cron.daysOfWeek.has(0));
  if (cron.dayOfMonthRestricted && cron.dayOfWeekRestricted) {
    return domMatch || dowMatch;
  }
  if (cron.dayOfMonthRestricted) return domMatch;
  if (cron.dayOfWeekRestricted) return dowMatch;
  return true;
}

function sorted(values: Set<number>, descending = false): number[] {
  return [...values].sort((left, right) =>
    descending ? right - left : left - right
  );
}

function nextCron(cron: ParsedCron, zone: string, after: number): number | undefined {
  const start = localParts(after, zone);
  const hours = sorted(cron.hours);
  const minutes = sorted(cron.minutes);
  let date = { year: start.year, month: start.month, day: start.day };
  for (let index = 0; index < MAX_SEARCH_DAYS; index += 1) {
    if (cronDayMatches(cron, date)) {
      for (const hour of hours) {
        for (const minute of minutes) {
          const wall = wallClockToEpoch(zone, {
            year: date.year,
            month: date.month,
            day: date.day,
            hour,
            minute,
            second: 0,
          });
          if (wall <= after) continue;
          if (
            wallMatches(wall, zone, {
              year: date.year,
              month: date.month,
              day: date.day,
              hour,
              minute,
              second: 0,
            })
          ) {
            return wall;
          }
        }
      }
    }
    date = addDays(date.year, date.month, date.day, 1);
  }
  return undefined;
}

function latestCron(cron: ParsedCron, zone: string, at: number): number | undefined {
  const start = localParts(at, zone);
  const hours = sorted(cron.hours, true);
  const minutes = sorted(cron.minutes, true);
  let date = { year: start.year, month: start.month, day: start.day };
  for (let index = 0; index < MAX_SEARCH_DAYS; index += 1) {
    if (cronDayMatches(cron, date)) {
      for (const hour of hours) {
        for (const minute of minutes) {
          const wall = wallClockToEpoch(zone, {
            year: date.year,
            month: date.month,
            day: date.day,
            hour,
            minute,
            second: 0,
          });
          if (wall > at) continue;
          if (
            wallMatches(wall, zone, {
              year: date.year,
              month: date.month,
              day: date.day,
              hour,
              minute,
              second: 0,
            })
          ) {
            return wall;
          }
        }
      }
    }
    date = addDays(date.year, date.month, date.day, -1);
  }
  return undefined;
}

function nextDailyOrWeekly(
  timing: Extract<ScheduleTiming, { kind: "daily" | "weekly" }>,
  after: number
): number | undefined {
  const time = parseTimeOfDay(timing.time);
  const start = localParts(after, timing.timeZone);
  const weekdays =
    timing.kind === "weekly" ? new Set(timing.weekdays) : undefined;
  const bound = timing.kind === "weekly" ? 15 : 8;
  for (let index = 0; index <= bound; index += 1) {
    const date = addDays(start.year, start.month, start.day, index);
    if (weekdays && !weekdays.has(isoWeekday(date))) continue;
    const wall = wallClockToEpoch(timing.timeZone, {
      year: date.year,
      month: date.month,
      day: date.day,
      hour: time.hour,
      minute: time.minute,
      second: time.second,
      millisecond: time.millisecond,
    });
    if (wall <= after) continue;
    if (
      wallMatches(wall, timing.timeZone, {
        year: date.year,
        month: date.month,
        day: date.day,
        hour: time.hour,
        minute: time.minute,
        second: time.second,
      })
    ) {
      return wall;
    }
  }
  return undefined;
}

function latestDailyOrWeekly(
  timing: Extract<ScheduleTiming, { kind: "daily" | "weekly" }>,
  at: number
): number | undefined {
  const time = parseTimeOfDay(timing.time);
  const start = localParts(at, timing.timeZone);
  const weekdays =
    timing.kind === "weekly" ? new Set(timing.weekdays) : undefined;
  const bound = timing.kind === "weekly" ? 15 : 8;
  for (let index = 0; index <= bound; index += 1) {
    const date = addDays(start.year, start.month, start.day, -index);
    if (weekdays && !weekdays.has(isoWeekday(date))) continue;
    const wall = wallClockToEpoch(timing.timeZone, {
      year: date.year,
      month: date.month,
      day: date.day,
      hour: time.hour,
      minute: time.minute,
      second: time.second,
      millisecond: time.millisecond,
    });
    if (wall > at) continue;
    if (
      wallMatches(wall, timing.timeZone, {
        year: date.year,
        month: date.month,
        day: date.day,
        hour: time.hour,
        minute: time.minute,
        second: time.second,
      })
    ) {
      return wall;
    }
  }
  return undefined;
}

/**
 * Smallest occurrence strictly after `afterMs`, or `undefined` when the
 * schedule has no further occurrence.
 */
export function nextOccurrence(
  timing: ScheduleTiming,
  afterMs: number
): number | undefined {
  switch (timing.kind) {
    case "at":
      return timing.at > afterMs ? timing.at : undefined;
    case "every": {
      const interval = timing.everySeconds * 1_000;
      if (afterMs < timing.startAt) return timing.startAt;
      const steps = Math.floor((afterMs - timing.startAt) / interval) + 1;
      return timing.startAt + steps * interval;
    }
    case "daily":
    case "weekly":
      return nextDailyOrWeekly(timing, afterMs);
    case "cron":
      return nextCron(parseCron(timing.expression), timing.timeZone, afterMs);
    default:
      return undefined;
  }
}

/**
 * Largest occurrence at or before `atMs`, or `undefined` when the schedule has
 * not produced an occurrence yet. Used to deliver a missed run exactly once
 * after downtime.
 */
export function latestOccurrenceAtOrBefore(
  timing: ScheduleTiming,
  atMs: number
): number | undefined {
  switch (timing.kind) {
    case "at":
      return timing.at <= atMs ? timing.at : undefined;
    case "every": {
      if (atMs < timing.startAt) return undefined;
      const interval = timing.everySeconds * 1_000;
      const steps = Math.floor((atMs - timing.startAt) / interval);
      return timing.startAt + steps * interval;
    }
    case "daily":
    case "weekly":
      return latestDailyOrWeekly(timing, atMs);
    case "cron":
      return latestCron(parseCron(timing.expression), timing.timeZone, atMs);
    default:
      return undefined;
  }
}

function requireZone(zone: unknown, fallback: string | undefined): string {
  const resolved =
    zone === undefined || (typeof zone === "string" && zone.trim().length === 0)
      ? fallback
      : typeof zone === "string"
        ? zone.trim()
        : undefined;
  if (!isValidTimeZone(resolved)) {
    throw new ScheduleError(
      `"${String(zone ?? fallback)}" is not a valid IANA time zone`,
      "SCHEDULE_INVALID_TIME_ZONE"
    );
  }
  return resolved;
}

/**
 * Validate and normalize one timing shape.
 *
 * Omitted zones fall back to `defaultTimeZone`, and an `every` timing without
 * `startAt` anchors one interval after `now` so creation does not fire
 * immediately.
 */
export function normalizeTiming(
  timing: ScheduleTiming,
  now: number,
  defaultTimeZone?: string
): ScheduleTiming {
  if (!timing || typeof timing !== "object" || Array.isArray(timing)) {
    fail("timing must be an object with a kind");
  }
  switch (timing.kind) {
    case "at":
      return { kind: "at", at: integer((timing as { at: unknown }).at, "timing.at") };
    case "every": {
      const interval = positiveInteger(
        (timing as { everySeconds: unknown }).everySeconds,
        "timing.everySeconds"
      );
      const rawStart = (timing as { startAt?: unknown }).startAt;
      const startAt =
        rawStart === undefined
          ? now + interval * 1_000
          : integer(rawStart, "timing.startAt");
      return { kind: "every", everySeconds: interval, startAt };
    }
    case "daily": {
      const time = parseTimeOfDay((timing as { time: unknown }).time);
      return {
        kind: "daily",
        time: time.canonical,
        timeZone: requireZone(
          (timing as { timeZone?: unknown }).timeZone,
          defaultTimeZone
        ),
      };
    }
    case "weekly": {
      const time = parseTimeOfDay((timing as { time: unknown }).time);
      const rawWeekdays = (timing as { weekdays?: unknown }).weekdays;
      if (!Array.isArray(rawWeekdays) || rawWeekdays.length === 0) {
        fail("timing.weekdays must be a non-empty array of ISO weekday numbers");
      }
      const weekdays = [
        ...new Set(
          rawWeekdays.map((value) => {
            const day = integer(value, "timing.weekdays[]");
            if (day < 1 || day > 7) {
              fail("timing.weekdays values must be 1 (Monday) through 7 (Sunday)");
            }
            return day;
          })
        ),
      ].sort((left, right) => left - right);
      return {
        kind: "weekly",
        time: time.canonical,
        timeZone: requireZone(
          (timing as { timeZone?: unknown }).timeZone,
          defaultTimeZone
        ),
        weekdays,
      };
    }
    case "cron": {
      const expression = canonicalCron((timing as { expression: unknown }).expression);
      return {
        kind: "cron",
        expression,
        timeZone: requireZone(
          (timing as { timeZone?: unknown }).timeZone,
          defaultTimeZone
        ),
      };
    }
    default:
      fail(
        `timing.kind must be one of at, every, daily, weekly, cron; received "${String(
          (timing as { kind?: unknown }).kind
        )}"`
      );
  }
}
