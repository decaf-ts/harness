import { ProviderValidationError } from "../../shared/errors";
import type { CliUpdateRequest } from "../shared/contracts";
import { CliMcpServer } from "../shared/models/CliMcpServer";
import {
  CLI_TIME_LIMIT,
  CLI_WAYS,
  type CliProvider,
  type CliWay,
} from "../shared/models/CliProvider";
import { CliVariable } from "../shared/models/CliVariable";
import { orderModels } from "./model-list";

const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const SERVER_NAME = /^[A-Za-z0-9_-]{1,64}$/;
/** Most entries of a list. */
const MAX_ENTRIES = 100;
/** Longest text of a field. */
const MAX_TEXT = 32_768;

/** What a request changes: the fields of the row, and the secrets that go with it. */
export interface CliChange {
  fields: Partial<CliProvider>;
  /** New value of each secret variable the request sets. */
  secrets: Map<string, string>;
  /** Secret variables that are no longer in the row. */
  dropped: string[];
}

function refused(message: string): ProviderValidationError {
  return new ProviderValidationError(message);
}

function record(value: unknown, what: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw refused(`${what} must be an object`);
  }
  return value as Record<string, unknown>;
}

function entries(value: unknown, field: string): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > MAX_ENTRIES) {
    throw refused(`${field} must be a list of at most ${MAX_ENTRIES} entries`);
  }
  return value.map((entry) => record(entry, `Each entry of ${field}`));
}

function text(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length > MAX_TEXT || value.includes("\0")) {
    throw refused(`${field} must be a text of at most ${MAX_TEXT} characters`);
  }
  return value;
}

function flag(value: unknown, field: string, absent?: boolean): boolean {
  if (value === undefined && absent !== undefined) return absent;
  if (typeof value !== "boolean") throw refused(`${field} must be true or false`);
  return value;
}

function noRepeated(names: string[], field: string): void {
  if (new Set(names).size !== names.length) throw refused(`${field} has a repeated name`);
}

function serverOf(entry: Record<string, unknown>): CliMcpServer {
  const { name, command, url } = entry;
  if (typeof name !== "string" || !SERVER_NAME.test(name)) {
    throw refused("The name of an MCP server has only letters, digits, dashes and underscores");
  }
  if (name === "harness_team") {
    throw refused("The name harness_team is of the harness");
  }
  const enabled = flag(entry.enabled, "enabled", true);
  const parts = Array.isArray(command) && command.length ? command : undefined;
  if (!!parts === !!url) {
    throw refused(`The MCP server "${name}" needs a command or an address, and not both`);
  }
  if (parts) {
    if (parts.length > MAX_ENTRIES || !text(parts[0], "command").trim()) {
      throw refused(`The command of the MCP server "${name}" is not valid`);
    }
    return new CliMcpServer({ name, command: parts.map((part) => text(part, "command")), enabled });
  }
  const address = URL.canParse(text(url, "url")) ? new URL(url as string) : undefined;
  if (!address || !/^https?:$/.test(address.protocol) || address.username || address.password) {
    throw refused(`The address of the MCP server "${name}" must be http or https, without a password`);
  }
  return new CliMcpServer({ name, url: address.href, enabled });
}

/** The variables of a request; a secret one without a value keeps the stored one. */
function variablesOf(
  value: unknown,
  current: CliVariable[]
): { environment: CliVariable[]; secrets: Map<string, string>; dropped: string[] } {
  const secrets = new Map<string, string>();
  const stored = new Set(current.filter(({ secret }) => secret).map(({ name }) => name));
  const environment = entries(value, "environment").map((entry) => {
    const { name } = entry;
    if (typeof name !== "string" || !VARIABLE_NAME.test(name)) {
      throw refused("The name of a variable has only letters, digits and underscores, at most 64");
    }
    const secret = flag(entry.secret, "secret", false);
    const given = entry.value === undefined ? undefined : text(entry.value, "value");
    if (!secret) {
      if (given === undefined) throw refused(`The variable "${name}" needs a value`);
      return new CliVariable({ name, value: given, secret });
    }
    // The store has no empty value.
    if (given?.trim()) secrets.set(name, given);
    else if (!stored.has(name)) throw refused(`The secret variable "${name}" needs a value`);
    return new CliVariable({ name, secret });
  });
  noRepeated(environment.map(({ name }) => name), "environment");
  const kept = new Set(environment.filter(({ secret }) => secret).map(({ name }) => name));
  return { environment, secrets, dropped: [...stored].filter((name) => !kept.has(name)) };
}

/**
 * @description Check a request to change a CLI
 * @summary Nothing is stored here, so a refused request changes nothing. Whether `command` can run
 * is for the caller, which knows the environment.
 * @param {CliUpdateRequest} request - the body of the request.
 * @param {CliProvider} current - the row as it is.
 * @return {CliChange} the fields to write and the secrets to store or remove.
 * @throws {ProviderValidationError} (400) for an unknown field or a bad value; the value is not repeated.
 * @function cliChange
 * @category Providers
 */
export function cliChange(request: CliUpdateRequest, current: CliProvider): CliChange {
  const change: CliChange = { fields: {}, secrets: new Map(), dropped: [] };
  const { fields } = change;
  for (const [field, value] of Object.entries(record(request, "The change of a CLI"))) {
    switch (field) {
      case "on":
      case "isolated":
        fields[field] = flag(value, field);
        break;
      case "command":
        fields.command = text(value, field).trim();
        break;
      case "way":
        if (!CLI_WAYS.includes(value as CliWay)) {
          throw refused(`way must be one of ${CLI_WAYS.join(", ")}`);
        }
        fields.way = value as CliWay;
        break;
      case "timeLimit": {
        const minutes = Number.isInteger(value) ? (value as number) : 0;
        if (minutes < CLI_TIME_LIMIT.min || minutes > CLI_TIME_LIMIT.max) {
          throw refused(`timeLimit must be from ${CLI_TIME_LIMIT.min} to ${CLI_TIME_LIMIT.max} minutes`);
        }
        fields.timeLimit = minutes;
        break;
      }
      case "mcpServers":
        fields.mcpServers = entries(value, field).map(serverOf);
        noRepeated(fields.mcpServers.map(({ name }) => name), field);
        break;
      case "environment": {
        const { environment, ...rest } = variablesOf(value, current.environment);
        fields.environment = environment;
        Object.assign(change, rest);
        break;
      }
      case "models":
        fields.models = orderModels(
          current.models,
          entries(value, field).map(({ id, enabled }) => ({
            id: text(id, "The id of a model"),
            ...(enabled === undefined ? {} : { enabled: flag(enabled, "enabled") }),
          }))
        );
        break;
      default:
        throw refused(`"${field.slice(0, 64)}" is not a setting of a CLI`);
    }
  }
  return change;
}
