import { BoardSourceError } from "../task/errors";

/**
 * @description What a card does when the ticket of a source changes status.
 * @typedef {("none"|"run"|"stop"|"archive")} BoardSourceStatusAction
 * @category Board
 */
export type BoardSourceStatusAction = "none" | "run" | "stop" | "archive";

/**
 * @description One mapped status of a source.
 * @interface BoardSourceStatusMapRow
 * @memberOf module:harness
 */
export interface BoardSourceStatusMapRow {
  /** Name of the status in the source. */
  from: string;
  /** Column of the board it maps to. */
  columnId: string;
  /** What the server does when the status changes to this one. */
  action: BoardSourceStatusAction;
}

/**
 * @description Paths of the ticket fields a source reads.
 * @summary A path is a dotted path inside the fields of the ticket, such as
 * `fields.summary` or `summary`. `sprint` is the id of a field that holds a
 * list of sprint objects.
 * @interface BoardSourceFieldMap
 * @memberOf module:harness
 */
export interface BoardSourceFieldMap {
  title?: string;
  description?: string;
  priority?: string;
  labels?: string;
  sprint?: string;
}

/**
 * @description Mapping of a board column back to a status of the ticket.
 * @interface BoardSourceStatusBack
 * @memberOf module:harness
 */
export interface BoardSourceStatusBack {
  /** Column of the board. */
  columnId: string;
  /** Status written to the ticket. */
  to: string;
}

/**
 * @description Settings of one board source, held in its integration binding.
 * @interface BoardSourceConfig
 * @memberOf module:harness
 */
export interface BoardSourceConfig {
  // Jira
  /** Base address of the Jira site, of a GitHub or GitLab server of your own, or of the Zendesk site. */
  baseUrl?: string;
  /** Account of the Jira site or e-mail of the Zendesk account. */
  username?: string;
  /** Project keys read by the source. */
  projectKeys?: string[];
  /** Explicit JQL query. */
  jql?: string;
  // GitHub
  /** Repository owner. */
  owner?: string;
  /** Repository name. */
  repo?: string;
  // GitLab
  /** Project path of the GitLab source (`group/sub/name`). */
  projectPath?: string;
  /** Labels an issue must carry, joined by commas in the request; at most 10. Default `[]`. */
  labels?: string[];
  /** The person said the server is inside their own network. Default false. */
  network: boolean;
  // Linear
  /** Team keys read by the Linear source (1 to 20 keys). */
  teamKeys?: string[];
  // Zendesk
  /** Words of the Zendesk search; empty is every ticket. */
  query?: string;
  /** Issue states read; defaults to `"all"`. */
  state?: "open" | "all";
  /** 0 reads only by hand; else 1 to 1440. Default 0. */
  everyMinutes: number;
  /** Default "pull". "push" reads nothing. */
  direction: "pull" | "both" | "push";
  /** Default true. */
  createTasks: boolean;
  /** Empty: the guess of the provider is used, as today. At most 40 rows, `from` once. */
  statusMap: BoardSourceStatusMapRow[];
  /** Names of the fields of the ticket. */
  fieldMap: BoardSourceFieldMap;
  writeStatus: boolean;
  statusBack: BoardSourceStatusBack[];
  writeEvidence: boolean;
  /** Whether the result comment carries the change and the last lines of the checks; only read with `writeEvidence`. Default false. */
  writeChange: boolean;
}

/** Every key a config may carry. */
export const BOARD_SOURCE_CONFIG_KEYS: readonly string[] = [
  "baseUrl",
  "username",
  "projectKeys",
  "jql",
  "owner",
  "repo",
  "projectPath",
  "labels",
  "network",
  "teamKeys",
  "query",
  "state",
  "everyMinutes",
  "direction",
  "createTasks",
  "statusMap",
  "fieldMap",
  "writeStatus",
  "statusBack",
  "writeEvidence",
  "writeChange",
];

/**
 * @description What the program knows about every board source it ships.
 * @summary The one list of the known sources: the settings answer it whole,
 * also while the plugin of a source is off, then any other registered source.
 * @type {ReadonlyArray<{ id: string; title: string; group: "tickets" | "code"; plugin: string; secret: string }>}
 * @const BOARD_SOURCES
 * @category Board
 */
export const BOARD_SOURCES = [
  { id: "jira", title: "Jira", group: "tickets", plugin: "@decaf-ts/harness-board-jira", secret: "JIRA_BOARD_" },
  { id: "linear", title: "Linear", group: "tickets", plugin: "@decaf-ts/harness-board-linear", secret: "LINEAR_BOARD_" },
  { id: "zendesk", title: "Zendesk", group: "tickets", plugin: "@decaf-ts/harness-board-zendesk", secret: "ZENDESK_BOARD_" },
  { id: "github", title: "GitHub", group: "code", plugin: "@decaf-ts/harness-board-github", secret: "GITHUB_BOARD_" },
  { id: "gitlab", title: "GitLab", group: "code", plugin: "@decaf-ts/harness-board-gitlab", secret: "GITLAB_BOARD_" },
] as const;

/**
 * @description Name of a board source group.
 * @typedef {("tickets"|"code"|"other")} BoardSourceGroup
 * @category Board
 */
export type BoardSourceGroup = "tickets" | "code" | "other";

const COMMON_SOURCE_FIELDS = [
  "everyMinutes",
  "direction",
  "createTasks",
  "statusMap",
  "writeStatus",
  "statusBack",
  "writeEvidence",
  "writeChange",
] as const;

/**
 * @description The fields of {@link BoardSourceConfig} each source takes.
 * @summary A field of another source is refused; a registered source without
 * a row here takes every known field.
 * @type {Readonly<Record<string, readonly string[]>>}
 * @const BOARD_SOURCE_FIELDS
 * @category Board
 */
export const BOARD_SOURCE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  jira: ["baseUrl", "username", "projectKeys", "jql", "fieldMap", "network", ...COMMON_SOURCE_FIELDS],
  github: ["baseUrl", "owner", "repo", "state", "labels", "network", ...COMMON_SOURCE_FIELDS],
  gitlab: ["baseUrl", "projectPath", "state", "labels", "network", ...COMMON_SOURCE_FIELDS],
  linear: ["teamKeys", ...COMMON_SOURCE_FIELDS],
  zendesk: ["baseUrl", "username", "query", ...COMMON_SOURCE_FIELDS],
};

const STATUS_ACTIONS: readonly BoardSourceStatusAction[] = [
  "none",
  "run",
  "stop",
  "archive",
];
const DIRECTIONS = ["pull", "both", "push"] as const;
const PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]*$/;
const FIELD_PATH = /^[A-Za-z0-9_.]{1,100}$/;
const FIELD_ID = /^[A-Za-z][A-Za-z0-9_]*$/;
const MAX_STATUS_MAP = 40;

function invalid(field: string, reason: string): BoardSourceError {
  return new BoardSourceError(`config field "${field}" ${reason}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function optionalText(
  value: unknown,
  field: string,
  max: number
): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw invalid(field, "must be a string");
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > max) {
    throw invalid(field, `must be at most ${max} characters`);
  }
  return trimmed;
}

function booleanOf(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "boolean") {
    throw invalid(field, "must be true or false");
  }
  return value;
}

function projectKeysOf(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    throw invalid("projectKeys", "must be a list of project keys");
  }
  const keys: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      throw invalid("projectKeys", "must contain strings");
    }
    const key = entry.trim();
    if (!key.length) continue;
    if (!PROJECT_KEY.test(key) || key.length > 64) {
      throw invalid(
        "projectKeys",
        "must contain letters, digits and underscores, starting with a letter"
      );
    }
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.length ? keys : undefined;
}

function labelsOf(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    throw invalid("labels", "must be a list of names");
  }
  const labels: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      throw invalid("labels", "must contain strings");
    }
    const label = entry.trim();
    if (!label.length) continue;
    if (label.includes(",")) {
      throw invalid("labels", "must not contain commas");
    }
    if (label.length > 100) {
      throw invalid("labels", "must have at most 100 characters");
    }
    if (!labels.includes(label)) labels.push(label);
  }
  if (labels.length > 10) {
    throw invalid("labels", "must have at most 10 names");
  }
  return labels;
}

function projectPathOf(value: unknown): string | undefined {
  const text = optionalText(value, "projectPath", 200);
  if (text === undefined) return undefined;
  if (!/^[^\s/]+(?:\/[^\s/]+)*$/.test(text)) {
    throw invalid("projectPath", "must be a project path like group/sub/name");
  }
  return text;
}

const TEAM_KEY = /^[A-Z][A-Z0-9]{0,9}$/;

function teamKeysOf(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) {
    throw invalid("teamKeys", "must be a list of team keys");
  }
  const keys: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      throw invalid("teamKeys", "must contain strings");
    }
    const key = entry.trim();
    if (!key.length) continue;
    if (!TEAM_KEY.test(key)) {
      throw invalid(
        "teamKeys",
        "must contain team keys of a capital letter and capital letters or digits, at most 10 characters"
      );
    }
    if (!keys.includes(key)) keys.push(key);
  }
  if (keys.length < 1) {
    throw invalid("teamKeys", "must have 1 to 20 keys");
  }
  if (keys.length > 20) {
    throw invalid("teamKeys", "must have at most 20 keys");
  }
  return keys;
}

function statusMapOf(value: unknown): BoardSourceStatusMapRow[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw invalid("statusMap", "must be a list");
  }
  if (value.length > MAX_STATUS_MAP) {
    throw invalid("statusMap", `must have at most ${MAX_STATUS_MAP} rows`);
  }
  const rows: BoardSourceStatusMapRow[] = [];
  const seen = new Set<string>();
  value.forEach((entry, index) => {
    if (!isRecord(entry)) {
      throw invalid(`statusMap[${index}]`, "must be an object");
    }
    for (const key of Object.keys(entry)) {
      if (!["from", "columnId", "action"].includes(key)) {
        throw invalid(`statusMap[${index}].${key}`, "is not a known field");
      }
    }
    const from = optionalText(entry.from, `statusMap[${index}].from`, 120);
    if (!from) {
      throw invalid(`statusMap[${index}].from`, "is required");
    }
    const normalized = from.toLowerCase();
    if (seen.has(normalized)) {
      throw invalid("statusMap", `names status "${from}" more than once`);
    }
    seen.add(normalized);
    const columnId = optionalText(
      entry.columnId,
      `statusMap[${index}].columnId`,
      120
    );
    if (!columnId) {
      throw invalid(`statusMap[${index}].columnId`, "is required");
    }
    const action = entry.action;
    if (
      typeof action !== "string" ||
      !STATUS_ACTIONS.includes(action as BoardSourceStatusAction)
    ) {
      throw invalid(
        `statusMap[${index}].action`,
        "must be one of none, run, stop, archive"
      );
    }
    rows.push({
      from,
      columnId,
      action: action as BoardSourceStatusAction,
    });
  });
  return rows;
}

function fieldMapOf(value: unknown): BoardSourceFieldMap {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    throw invalid("fieldMap", "must be an object");
  }
  const out: BoardSourceFieldMap = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!["title", "description", "priority", "labels", "sprint"].includes(key)) {
      throw invalid(`fieldMap.${key}`, "is not a known field");
    }
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== "string") {
      throw invalid(`fieldMap.${key}`, "must be a string");
    }
    const trimmed = raw.trim();
    if (!trimmed.length) continue;
    const pattern = key === "labels" || key === "sprint" ? FIELD_ID : FIELD_PATH;
    if (!pattern.test(trimmed)) {
      throw invalid(
        `fieldMap.${key}`,
        key === "labels" || key === "sprint"
          ? "must be a field name of letters, digits and underscores, starting with a letter"
          : "must be a path of letters, digits, underscores and dots, up to 100 characters"
      );
    }
    out[key as keyof BoardSourceFieldMap] = trimmed;
  }
  return out;
}

function statusBackOf(value: unknown): BoardSourceStatusBack[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    throw invalid("statusBack", "must be a list");
  }
  return value.map((entry, index) => {
    if (!isRecord(entry)) {
      throw invalid(`statusBack[${index}]`, "must be an object");
    }
    for (const key of Object.keys(entry)) {
      if (!["columnId", "to"].includes(key)) {
        throw invalid(`statusBack[${index}].${key}`, "is not a known field");
      }
    }
    const columnId = optionalText(
      entry.columnId,
      `statusBack[${index}].columnId`,
      120
    );
    if (!columnId) {
      throw invalid(`statusBack[${index}].columnId`, "is required");
    }
    const to = optionalText(entry.to, `statusBack[${index}].to`, 200);
    if (!to) {
      throw invalid(`statusBack[${index}].to`, "is required");
    }
    return { columnId, to };
  });
}

/**
 * @description Validate and normalize the config of one board source.
 * @summary Fills every default (`labels: []`, `network: false`, `state: "all"`, `everyMinutes: 0`,
 * `direction: "pull"`, `createTasks: true`, `statusMap: []`, `fieldMap: {}`, team keys and
 * Zendesk query absent when blank,
 * `writeStatus: false`, `statusBack: []`, `writeEvidence: false`,
 * `writeChange: false`). `writeChange` is read only with `writeEvidence`. An unknown
 * key or a field of the wrong shape is refused with a
 * {@link BoardSourceError} (400) that names the field.
 * @param {unknown} value - candidate config.
 * @param {string} [sourceId] - source the config is for; the fields of the source table
 * ({@link BOARD_SOURCE_FIELDS}) only are allowed when given.
 * @returns {BoardSourceConfig} the validated config with its defaults.
 * @throws {BoardSourceError} (400) when a field is unknown, belongs to another source, or is invalid.
 * @function readSourceConfig
 * @category Board
 */
export function readSourceConfig(
  value: unknown,
  sourceId?: string
): BoardSourceConfig {
  return parseSourceConfig(value, sourceId);
}

/**
 * @description Safely read the settings of a source binding
 * @summary Keeps only the keys allowed for the source (its row in
 * {@link BOARD_SOURCE_FIELDS}, or every known key without a `sourceId`),
 * dropping any older, unrecognized or other-source field, and falls back to
 * the defaults when nothing usable is left.
 * @param {unknown} raw - stored binding config.
 * @param {string} [sourceId] - source the stored config belongs to.
 * @returns {BoardSourceConfig} the validated config with its defaults.
 * @function sourceConfigOf
 * @category Board
 */
export function sourceConfigOf(
  raw: unknown,
  sourceId?: string
): BoardSourceConfig {
  const allowed = sourceId ? BOARD_SOURCE_FIELDS[sourceId] : undefined;
  try {
    return parseSourceConfig(raw, sourceId);
  } catch {
    const source = isRecord(raw) ? raw : {};
    const known = Object.fromEntries(
      Object.entries(source).filter(
        ([key]) =>
          BOARD_SOURCE_CONFIG_KEYS.includes(key) &&
          (!allowed || allowed.includes(key))
      )
    );
    try {
      return parseSourceConfig(known, sourceId);
    } catch {
      return parseSourceConfig({}, sourceId);
    }
  }
}

function parseSourceConfig(
  value: unknown,
  sourceId?: string
): BoardSourceConfig {
  if (value === undefined || value === null) {
    value = {};
  }
  if (!isRecord(value)) {
    throw invalid("config", "must be an object");
  }
  const allowed = sourceId ? BOARD_SOURCE_FIELDS[sourceId] : undefined;
  for (const key of Object.keys(value)) {
    if (
      !BOARD_SOURCE_CONFIG_KEYS.includes(key) ||
      (allowed && !allowed.includes(key))
    ) {
      throw invalid(key, "is not a known field");
    }
  }
  const baseUrl = optionalText(value.baseUrl, "baseUrl", 500);
  const username = optionalText(value.username, "username", 200);
  const projectKeys = projectKeysOf(value.projectKeys);
  const jql = optionalText(value.jql, "jql", 4000);
  const owner = optionalText(value.owner, "owner", 100);
  const repo = optionalText(value.repo, "repo", 100);
  const projectPath = projectPathOf(value.projectPath);
  const labels = labelsOf(value.labels);
  const network = booleanOf(value.network, "network", false);
  const teamKeys = teamKeysOf(value.teamKeys);
  const query = optionalText(value.query, "query", 500);
  let state: "open" | "all" = "all";
  if (value.state !== undefined && value.state !== null) {
    if (value.state !== "open" && value.state !== "all") {
      throw invalid("state", 'must be "open" or "all"');
    }
    state = value.state;
  }
  let everyMinutes = 0;
  if (value.everyMinutes !== undefined && value.everyMinutes !== null) {
    if (
      typeof value.everyMinutes !== "number" ||
      !Number.isInteger(value.everyMinutes) ||
      value.everyMinutes < 0 ||
      value.everyMinutes > 1440
    ) {
      throw invalid("everyMinutes", "must be a whole number from 0 to 1440");
    }
    everyMinutes = value.everyMinutes;
  }
  let direction: BoardSourceConfig["direction"] = "pull";
  if (value.direction !== undefined && value.direction !== null) {
    if (!DIRECTIONS.includes(value.direction as BoardSourceConfig["direction"])) {
      throw invalid("direction", 'must be "pull", "both" or "push"');
    }
    direction = value.direction as BoardSourceConfig["direction"];
  }
  const writeEvidence = booleanOf(value.writeEvidence, "writeEvidence", false);
  const writeChange = booleanOf(value.writeChange, "writeChange", false);
  const config: BoardSourceConfig = {
    ...(baseUrl !== undefined ? { baseUrl } : {}),
    ...(username !== undefined ? { username } : {}),
    ...(projectKeys !== undefined ? { projectKeys } : {}),
    ...(jql !== undefined ? { jql } : {}),
    ...(owner !== undefined ? { owner } : {}),
    ...(repo !== undefined ? { repo } : {}),
    ...(projectPath !== undefined ? { projectPath } : {}),
    labels: labels ?? [],
    network,
    ...(teamKeys !== undefined ? { teamKeys } : {}),
    ...(query !== undefined ? { query } : {}),
    state,
    everyMinutes,
    direction,
    createTasks: booleanOf(value.createTasks, "createTasks", true),
    statusMap: statusMapOf(value.statusMap),
    fieldMap: fieldMapOf(value.fieldMap),
    writeStatus: booleanOf(value.writeStatus, "writeStatus", false),
    statusBack: statusBackOf(value.statusBack),
    writeEvidence,
    writeChange: writeEvidence && writeChange,
  };
  return config;
}
