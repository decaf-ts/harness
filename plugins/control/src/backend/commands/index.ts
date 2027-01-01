/**
 * @description Registers the `/control` generic command and policy-derived curated commands from control surface metadata.
 */
import { defineCommand } from "@decaf-ts/integrations/plugins/sdk";
import { DCP_VERSION, toControlError } from "@decaf-ts/integrations/control";
import type { ControlService } from "../services/ControlService.js";

interface NamedCommand {
  id: string;
  name: string;
  title: string;
  description: string;
  hint?: string;
  timeoutMs?: number;
  run: (invocation: any) => Promise<unknown> | unknown;
}

interface CommandHost {
  contributions?: {
    register(contribution: unknown, options?: { pluginId?: string }): () => void;
  };
  commands?: {
    register(registration: unknown, options?: { pluginId?: string }): () => void;
  };
  registerContribution?: (contribution: unknown) => () => void;
  pluginId?: string;
}

function splitTokens(raw: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | undefined;
  for (let i = 0; i < raw.length; i += 1) {
    const char = raw[i];
    if (quote) {
      if (char === quote) quote = undefined;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char as "'" | '"';
      continue;
    }
    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }
  if (current) tokens.push(current);
  return tokens;
}

function parseJsonArgs(rest: string): Record<string, unknown> {
  const trimmed = rest.trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("args must be a JSON object");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    throw toControlError(error);
  }
}

function isDateToken(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function parseCostsArgs(raw: string): Record<string, unknown> {
  const tokens = splitTokens(raw);
  const args: Record<string, unknown> = {};
  if (tokens.length === 0) return args;
  let index = 0;
  if (!isDateToken(tokens[0])) {
    args.project = tokens[0];
    index = 1;
  }
  const dates = tokens.slice(index).filter(isDateToken);
  if (dates.length > 0) args.from = dates[0];
  if (dates.length > 1) args.to = dates[1];
  return args;
}

function parsePendingArgs(raw: string): Record<string, unknown> {
  const tokens = splitTokens(raw);
  const args: Record<string, unknown> = { category: "interaction", limit: 20 };
  if (tokens.includes("approvals")) {
    args.kind = "approval";
    delete args.category;
  }
  if (tokens.includes("questions")) {
    args.kind = "question";
  }
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const limit = Number(token);
      if (limit >= 1 && limit <= 50) args.limit = limit;
    }
  }
  return args;
}

function parseNewArgs(raw: string): Record<string, unknown> {
  const tokens = splitTokens(raw);
  const args: Record<string, unknown> = {};
  if (tokens[0] && !/^\d+$/.test(tokens[0])) {
    args.workspace = tokens[0];
    if (tokens.length > 1) args.title = tokens.slice(1).join(" ");
  } else if (tokens.length > 0) {
    args.title = tokens.join(" ");
  }
  return args;
}

function parseSettingArgs(raw: string): Record<string, unknown> {
  const tokens = splitTokens(raw);
  if (tokens.length < 2) {
    return {};
  }
  const key = tokens[0];
  const rawValue = tokens.slice(1).join(" ");
  let value: unknown = rawValue;
  if (rawValue === "true") value = true;
  else if (rawValue === "false") value = false;
  else if (/^-?\d+(\.\d+)?$/.test(rawValue)) value = Number(rawValue);
  else if (
    (rawValue.startsWith("{") && rawValue.endsWith("}")) ||
    (rawValue.startsWith("[") && rawValue.endsWith("]"))
  ) {
    try {
      value = JSON.parse(rawValue);
    } catch {
      value = rawValue;
    }
  }
  return { key, value };
}

function parseCuratedArgs(name: string, raw: string): Record<string, unknown> {
  switch (name) {
    case "costs":
      return parseCostsArgs(raw);
    case "pending":
      return parsePendingArgs(raw);
    case "new":
      return parseNewArgs(raw);
    case "setting":
      return parseSettingArgs(raw);
    default: {
      const tokens = splitTokens(raw);
      if (tokens.length === 1 && tokens[0].startsWith("{")) {
        return parseJsonArgs(tokens[0]);
      }
      return parseJsonArgs(raw);
    }
  }
}

function successResult(payload: Record<string, unknown>): {
  kind: "success" | "error";
  text: string;
} {
  if (payload.ok === false) {
    return errorResult(payload.error);
  }
  return {
    kind: "success",
    text: JSON.stringify(payload.result ?? payload),
  };
}

function errorResult(error: unknown): { kind: "error"; text: string } {
  const info = toControlError(error).toInfo();
  const approval =
    info.code === "APPROVAL_REQUIRED"
      ? " Resolve the approval on the host approval surface, then retry."
      : "";
  return {
    kind: "error",
    text: `${info.code}: ${info.message}${approval}`,
  };
}

function anyOpAllowed(control: ControlService, channel: "command"): boolean {
  const registry = control.registryRef();
  for (const entry of registry.listSurfaces()) {
    const surface = entry.descriptor;
    for (const name of Object.keys(surface.ops ?? {})) {
      if (control.isOpAllowed(surface.id, name, "op", undefined, channel)) {
        return true;
      }
    }
    for (const name of Object.keys(surface.queries ?? {})) {
      if (control.isOpAllowed(surface.id, name, "query", undefined, channel)) {
        return true;
      }
    }
  }
  return false;
}

function runOp(
  control: ControlService,
  surface: string,
  name: string,
  args: Record<string, unknown>,
  invocation: any,
  kind: "op" | "query"
): Promise<Record<string, unknown>> {
  const context = {
    principal: "local:command",
    channel: "command" as const,
    ...(typeof invocation?.sessionId === "string"
      ? { session: invocation.sessionId }
      : {}),
    autoVersion: true,
  };
  if (kind === "query") {
    return control.query(
      { v: DCP_VERSION, kind: "query", surface, query: name, args, id: invocation?.commandId },
      context
    );
  }
  return control.execute(
    { v: DCP_VERSION, kind: "execute", surface, op: name, args, id: invocation?.commandId },
    context
  );
}

function curatedSpecs(control: ControlService): Array<NamedCommand & {
  surface: string;
  opName: string;
  kind: "op" | "query";
  commandName: string;
}> {
  const registry = control.registryRef();
  const specs: Array<NamedCommand & {
    surface: string;
    opName: string;
    kind: "op" | "query";
    commandName: string;
  }> = [];
  for (const entry of registry.listSurfaces()) {
    const surface = entry.descriptor;
    for (const opName of Object.keys(surface.ops ?? {}).sort()) {
      const descriptor = surface.ops![opName];
      if (!descriptor.command || typeof descriptor.command !== "object") continue;
      if (!control.isOpAllowed(surface.id, opName, "op", undefined, "command")) {
        continue;
      }
      const command = descriptor.command;
      const queryExists = Boolean(registry.getQuery(surface.id, opName));
      const kind: "op" | "query" =
        descriptor.kind === "query" && queryExists ? "query" : "op";
      specs.push({
        id: `control.command.${command.name}`,
        name: command.name,
        commandName: command.name,
        title: command.title,
        description: descriptor.summary,
        ...(command.hint ? { hint: command.hint } : {}),
        surface: surface.id,
        opName,
        kind,
        timeoutMs: 30000,
        run: async (invocation: any) => {
          try {
            const args = parseCuratedArgs(command.name, invocation?.args ?? "");
            const payload = await runOp(
              control,
              surface.id,
              opName,
              args,
              invocation,
              kind
            );
            return successResult(payload);
          } catch (error) {
            return errorResult(error);
          }
        },
      } as any);
    }
  }
  return specs;
}

function genericSpec(control: ControlService): NamedCommand {
  return {
    id: "control.command.generic",
    name: "control",
    title: "Control",
    description:
      "Run a control operation: /control <surface> <op> [json]",
    hint: "<surface> <op> [json]",
    timeoutMs: 30000,
    run: async (invocation: any) => {
      try {
        const tokens = splitTokens(invocation?.args ?? "");
        if (tokens.length === 0) {
          return {
            kind: "error",
            text: "Usage: /control <surface> <op> [json]",
          };
        }
        let surface: string;
        let opName: string;
        if (tokens[0].includes(".")) {
          const dot = tokens[0].indexOf(".");
          surface = tokens[0].slice(0, dot);
          opName = tokens[0].slice(dot + 1);
        } else {
          if (!tokens[1]) {
            return {
              kind: "error",
              text: "Usage: /control <surface> <op> [json]",
            };
          }
          surface = tokens[0];
          opName = tokens[1];
        }
        const candidates = [opName];
        if (opName.startsWith(`${surface}.`)) {
          candidates.push(opName.slice(surface.length + 1));
        } else {
          candidates.push(`${surface}.${opName}`);
        }
        const rest = (invocation?.args ?? "").trim();
        let opEnd = 0;
        if (tokens[0].includes(".")) {
          const start = rest.indexOf(tokens[0]);
          opEnd = start + tokens[0].length;
        } else {
          const start = rest.indexOf(tokens[0]);
          const afterSurface = rest.slice(start + tokens[0].length);
          const rel = afterSurface.indexOf(tokens[1]);
          opEnd = start + tokens[0].length + rel + tokens[1].length;
        }
        const remainder = rest.slice(opEnd).trim();
        const args = remainder ? parseJsonArgs(remainder) : {};
        const registry = control.registryRef();
        let resolvedName = opName;
        let kind: "op" | "query" = "op";
        let found = false;
        for (const candidate of candidates) {
          if (registry.getOp(surface, candidate)) {
            resolvedName = candidate;
            kind = "op";
            found = true;
            break;
          }
          if (registry.getQuery(surface, candidate)) {
            resolvedName = candidate;
            kind = "query";
            found = true;
            break;
          }
        }
        if (!found) resolvedName = opName;
        const payload = await runOp(
          control,
          surface,
          resolvedName,
          args,
          invocation,
          kind
        );
        return successResult(payload);
      } catch (error) {
        return errorResult(error);
      }
    },
  };
}

/**
 * @description Registers policy-filtered control commands on the host command surface
 * @summary Reconciles the desired command set against the active policy: it
 * registers one curated command for every surface op that declares a
 * `command` descriptor and is allowed on the `command` channel (for example
 * `/costs`, `/pending`, `/new`, `/setting`), and the generic
 * `/control <surface> <op> [json]` command whenever any op or query is allowed
 * on that channel. Commands run as principal `local:command`, and the returned
 * disposer removes every registration and the policy subscription. Reconciles
 * again whenever the policy changes.
 * @param {CommandHost} ctx - host context exposing `contributions`, `commands`, or `registerContribution`.
 * @param {ControlService} control - the control service to read surfaces and policy from.
 * @return {Function} a disposer that unsubscribes and removes all registered commands.
 * @function registerControlCommands
 * @category Control
 */
export function registerControlCommands(
  ctx: CommandHost,
  control: ControlService
): () => void {
  const pluginId = ctx.pluginId;
  const active = new Map<string, () => void>();
  const registerOne = (spec: NamedCommand): void => {
    if (active.has(spec.id)) return;
    const disposers: Array<() => void> = [];
    try {
      const contribution = defineCommand({
        id: spec.id,
        title: spec.title,
        description: spec.description,
        name: spec.name,
        ...(spec.hint ? { input: { hint: spec.hint } } : {}),
      } as any);
      if (ctx.contributions) {
        const dispose = ctx.contributions.register(contribution, {
          ...(pluginId ? { pluginId } : {}),
        });
        if (typeof dispose === "function") disposers.push(dispose);
      } else if (ctx.registerContribution) {
        const dispose = ctx.registerContribution(contribution);
        if (typeof dispose === "function") disposers.push(dispose);
      }
      if (ctx.commands) {
        const dispose = ctx.commands.register(
          {
            id: spec.id,
            run: spec.run,
            ...(spec.timeoutMs !== undefined ? { timeoutMs: spec.timeoutMs } : {}),
          },
          { ...(pluginId ? { pluginId } : {}) }
        );
        if (typeof dispose === "function") disposers.push(dispose);
      }
    } catch {
      for (const dispose of disposers.reverse()) {
        try {
          dispose();
        } catch {
          // ignore
        }
      }
      return;
    }
    active.set(spec.id, () => {
      for (const dispose of disposers.splice(0).reverse()) {
        try {
          dispose();
        } catch {
          // ignore
        }
      }
    });
  };
  const reconcile = (): void => {
    const allowed = new Map<string, NamedCommand>();
    for (const spec of curatedSpecs(control)) {
      allowed.set(spec.id, spec);
    }
    if (anyOpAllowed(control, "command")) {
      const generic = genericSpec(control);
      allowed.set(generic.id, generic);
    }
    for (const [id, dispose] of [...active]) {
      if (!allowed.has(id)) {
        dispose();
        active.delete(id);
      }
    }
    for (const [id, spec] of allowed) {
      if (!active.has(id)) registerOne(spec);
    }
  };
  reconcile();
  const disposePolicy = control.onPolicyChange(reconcile);
  return () => {
    disposePolicy();
    for (const [id, dispose] of [...active]) {
      dispose();
      active.delete(id);
    }
  };
}
