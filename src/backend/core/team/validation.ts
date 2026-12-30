import { TeamError } from "./errors";

const TASK_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const TEAM_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export function requiredText(
  value: unknown,
  field: string,
  maxLength: number
): string {
  if (typeof value !== "string") {
    throw new TeamError(`${field} must be a string`, "TEAM_INVALID_ARGUMENT");
  }
  const text = value.trim();
  if (text.length === 0) {
    throw new TeamError(`${field} must be non-empty`, "TEAM_INVALID_ARGUMENT");
  }
  if (text.length > maxLength) {
    throw new TeamError(
      `${field} exceeds ${maxLength} characters`,
      "TEAM_INVALID_ARGUMENT"
    );
  }
  return text;
}

export function optionalText(
  value: unknown,
  field: string,
  maxLength: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  return requiredText(value, field, maxLength);
}

export function requiredId(
  value: unknown,
  field: string,
  pattern: RegExp = TASK_ID_PATTERN
): string {
  const text = requiredText(value, field, 256);
  if (!pattern.test(text)) {
    throw new TeamError(
      `${field} "${text}" contains unsupported characters`,
      "TEAM_INVALID_ARGUMENT"
    );
  }
  return text;
}

export function teamIdOf(value: unknown): string {
  return requiredId(value, "teamId", TEAM_ID_PATTERN);
}

export function taskIdOf(value: unknown): string {
  return requiredId(value, "taskId", TASK_ID_PATTERN);
}

export function writeScope(value: unknown): string {
  if (typeof value !== "string") {
    throw new TeamError(
      "write scope must be a string",
      "TEAM_INVALID_WRITE_SCOPE"
    );
  }
  const normalized = value
    .replaceAll("\\", "/")
    .replace(/^\.\//u, "")
    .replace(/\/+$/u, "");
  const segments = normalized.split("/");
  if (
    normalized.length === 0 ||
    normalized.startsWith("/") ||
    /^[a-z]:/iu.test(normalized) ||
    segments.some(
      (segment) =>
        segment.length === 0 || segment === "." || segment === ".."
    )
  ) {
    throw new TeamError(
      `invalid workspace-relative write scope ${JSON.stringify(value)}`,
      "TEAM_INVALID_WRITE_SCOPE"
    );
  }
  return normalized;
}

export function writeScopesOf(values: readonly string[] | undefined): string[] {
  if (values === undefined) return [];
  if (!Array.isArray(values)) {
    throw new TeamError(
      "writeScopes must be an array",
      "TEAM_INVALID_ARGUMENT"
    );
  }
  return [...new Set(values.map((value) => writeScope(value)))];
}

export function dependenciesOf(
  values: readonly string[] | undefined,
  self?: string
): string[] {
  if (values === undefined) return [];
  if (!Array.isArray(values)) {
    throw new TeamError(
      "blockedBy must be an array",
      "TEAM_INVALID_ARGUMENT"
    );
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const id = taskIdOf(value);
    if (self !== undefined && id === self) {
      throw new TeamError(
        "a team task cannot block itself",
        "TEAM_TASK_DEPENDENCY_CYCLE"
      );
    }
    if (seen.has(id)) {
      throw new TeamError(
        `duplicate blocker "${id}"`,
        "TEAM_INVALID_ARGUMENT"
      );
    }
    seen.add(id);
    result.push(id);
  }
  return result;
}
