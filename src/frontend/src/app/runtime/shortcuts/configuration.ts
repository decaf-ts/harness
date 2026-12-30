import { HarnessError } from "@decaf-ts/harness/shared";
import {
  bindingKey,
  isWebBindingAllowed,
  normalizeBinding,
} from "./binding";
import type {
  NormalizedBinding,
  ShortcutBinding,
  ShortcutCommandId,
  ShortcutModifier,
  ShortcutPlatform,
  ShortcutProfile,
  ShortcutRuntime,
} from "./binding";

export interface ShortcutDocument {
  readonly schemaVersion: 1 | 2;
  readonly profiles: Readonly<
    Partial<Record<ShortcutProfile, Readonly<Record<string, ShortcutBinding | null>>>>
  >;
}

export interface ShortcutDefinition {
  readonly id: ShortcutCommandId;
  readonly defaults: Readonly<Partial<Record<ShortcutProfile, ShortcutBinding>>>;
  readonly fixed?: readonly [ShortcutBinding, ...ShortcutBinding[]];
}

export type BindingIssue =
  | "reserved"
  | "unsupported-browser"
  | "modifier-required"
  | "unsupported-key";

export interface EffectiveShortcut {
  readonly id: ShortcutCommandId;
  readonly binding: NormalizedBinding | null;
  readonly modified: boolean;
  readonly conflicts: readonly ShortcutCommandId[];
  readonly issue: BindingIssue | null;
}

export type ShortcutEdit =
  | { type: "set"; id: ShortcutCommandId; binding: ShortcutBinding | null }
  | { type: "reset"; id: ShortcutCommandId }
  | { type: "reset-all" };

const MODIFIERS = ["primary", "control", "alt", "shift", "meta"] as const;
const commandPattern = /^[a-z][a-zA-Z0-9-]*(?:\.[a-zA-Z][a-zA-Z0-9-]*)+$/u;

function invalid(message: string): HarnessError {
  return new HarnessError(message, "ShortcutConfigurationError", 400);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseBinding(value: unknown): ShortcutBinding | null {
  if (value === null) return null;
  if (
    !record(value) ||
    Object.keys(value).some(
      (key) => key !== "code" && key !== "secondCode" && key !== "modifiers",
    ) ||
    typeof value["code"] !== "string" ||
    !Array.isArray(value["modifiers"]) ||
    (Object.hasOwn(value, "secondCode") && typeof value["secondCode"] !== "string") ||
    !value["modifiers"].every(
      (modifier: unknown): modifier is ShortcutModifier =>
        typeof modifier === "string" &&
        (MODIFIERS as readonly string[]).includes(modifier),
    )
  ) {
    throw invalid("Invalid shortcut binding");
  }
  const binding: ShortcutBinding = {
    code: value["code"],
    modifiers: value["modifiers"],
    ...(typeof value["secondCode"] === "string"
      ? { secondCode: value["secondCode"] }
      : {}),
  };
  normalizeBinding(binding, "windows");
  return binding;
}

export function parseShortcutDocument(
  raw: string | null,
): ShortcutDocument | "invalid" | "future" {
  if (raw === null) return { schemaVersion: 1, profiles: {} };
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value)) return "invalid";
    if (typeof value["schemaVersion"] === "number" && value["schemaVersion"] > 2) {
      return "future";
    }
    if (
      (value["schemaVersion"] !== 1 && value["schemaVersion"] !== 2) ||
      !record(value["profiles"]) ||
      Object.keys(value).some(
        (key) => key !== "schemaVersion" && key !== "profiles",
      )
    ) {
      return "invalid";
    }
    const profiles: Record<string, Record<string, ShortcutBinding | null>> = {};
    for (const [profile, overrides] of Object.entries(value["profiles"])) {
      if (
        !/^(desktop|web):(macos|windows|linux)$/u.test(profile) ||
        !record(overrides)
      ) {
        return "invalid";
      }
      const bindings: Record<string, ShortcutBinding | null> = {};
      for (const [id, binding] of Object.entries(overrides)) {
        if (!commandPattern.test(id)) return "invalid";
        const parsed = parseBinding(binding);
        if (value["schemaVersion"] === 1 && parsed?.["secondCode"] !== undefined) {
          return "invalid";
        }
        bindings[id] = parsed;
      }
      profiles[profile] = bindings;
    }
    return { schemaVersion: value["schemaVersion"], profiles };
  } catch {
    return "invalid";
  }
}

const WEB_RESERVED_CODES = [
  "KeyC",
  "KeyV",
  "KeyX",
  "KeyZ",
  "KeyY",
  "KeyA",
  "KeyR",
  "KeyT",
  "KeyW",
  "KeyN",
  "KeyF",
  "KeyL",
] as const;

/** Browser keys a person can never take on the web: copy, paste, undo, reload, find, address, tab and window keys. */
function isReservedWebBinding(
  binding: NormalizedBinding,
  platform: ShortcutPlatform,
): boolean {
  const primary = platform === "macos" ? "meta" : "control";
  if (!binding.modifiers.includes(primary)) return false;
  const rest = binding.modifiers.filter((modifier) => modifier !== primary);
  if (rest.length === 0) {
    return (
      (WEB_RESERVED_CODES as readonly string[]).includes(binding.code) ||
      /^Digit[1-9]$/u.test(binding.code)
    );
  }
  return (
    rest.length === 1 &&
    rest[0] === "shift" &&
    ["KeyW", "KeyT", "KeyN"].includes(binding.code)
  );
}

export function bindingIssue(
  binding: NormalizedBinding,
  runtime: ShortcutRuntime,
  platform: ShortcutPlatform,
): BindingIssue | null {
  const { code, modifiers } = binding;
  if (runtime === "web" && isReservedWebBinding(binding, platform)) {
    return "reserved";
  }
  if (runtime === "desktop" && (platform === "windows" || platform === "macos")) {
    return null;
  }
  if (binding["secondCode"] !== undefined) return "unsupported-key";
  if (modifiers.length === 0 || modifiers.every((modifier) => modifier === "shift")) {
    return "modifier-required";
  }
  if ((platform === "windows" || platform === "macos") && modifiers.length >= 3) {
    return null;
  }
  const primary = modifiers.includes(platform === "macos" ? "meta" : "control");
  if (
    [
      "Escape",
      "Tab",
      "Space",
      "Backspace",
      "Delete",
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
    ].includes(code) ||
    (code === "Enter" && !modifiers.includes("alt")) ||
    (primary &&
      ["KeyC", "KeyV", "KeyX", "KeyZ", "KeyY", "KeyQ", "KeyH"].includes(code)) ||
    (primary && code === "KeyA" && !modifiers.includes("shift")) ||
    (platform !== "macos" &&
      (modifiers.includes("meta") ||
        (modifiers.includes("alt") && ["F4", "F2"].includes(code)))) ||
    (platform === "macos" &&
      modifiers.includes("control") &&
      modifiers.includes("meta") &&
      !(code === "KeyW" && modifiers.length === 2)) ||
    (platform === "macos" && modifiers.includes("alt") && !primary)
  ) {
    return "reserved";
  }
  if (runtime === "web" && !isWebBindingAllowed(binding, platform)) {
    return "unsupported-browser";
  }
  return null;
}

export function resolveShortcutDefault(
  definition: ShortcutDefinition,
  runtime: ShortcutRuntime,
  platform: ShortcutPlatform,
): ShortcutBinding | undefined {
  return definition["defaults"][`${runtime}:${platform}`];
}

export function effectiveShortcuts(
  definitions: readonly ShortcutDefinition[],
  document: ShortcutDocument,
  runtime: ShortcutRuntime,
  platform: ShortcutPlatform,
): readonly EffectiveShortcut[] {
  const overrides = document["profiles"][`${runtime}:${platform}`] ?? {};
  const fixed = definitions.flatMap(
    (row) =>
      row["fixed"]?.map((binding) => ({
        id: row["id"],
        binding: normalizeBinding(binding, platform),
      })) ?? [],
  );
  const rows = definitions
    .filter((row) => row["fixed"] === undefined)
    .map(({ id, defaults }) => {
      const modified = Object.hasOwn(overrides, id);
      const candidate = modified
        ? overrides[id]
        : resolveShortcutDefault({ id, defaults }, runtime, platform);
      const binding =
        candidate == null ? null : normalizeBinding(candidate, platform);
      return {
        id,
        binding,
        modified,
        issue:
          binding === null ? null : bindingIssue(binding, runtime, platform),
      };
    });
  return rows.map((row) => {
    const binding = row["binding"];
    return {
      ...row,
      conflicts:
        binding === null
          ? []
          : [
              ...new Set([
                ...rows
                  .filter(
                    (other) =>
                      other["id"] !== row["id"] &&
                      other["binding"] !== null &&
                      other.issue === null &&
                      overlappingBindings(other["binding"], binding) &&
                      (!row.modified || other.modified),
                  )
                  .map((other) => other["id"]),
                ...fixed
                  .filter((other) => overlappingBindings(other["binding"], binding))
                  .map((other) => other["id"]),
              ]),
            ],
    };
  });
}

export function overlappingBindings(
  left: NormalizedBinding,
  right: NormalizedBinding,
): boolean {
  if (left["modifiers"].join("+") !== right["modifiers"].join("+")) return false;
  if (left["secondCode"] !== undefined && right["secondCode"] !== undefined) {
    return bindingKey(left) === bindingKey(right);
  }
  return [left["code"], left["secondCode"]].some(
    (code) =>
      code !== undefined &&
      (code === right["code"] || code === right["secondCode"]),
  );
}

export function editShortcutDocument(
  document: ShortcutDocument,
  edit: ShortcutEdit,
  runtime: ShortcutRuntime,
  platform: ShortcutPlatform,
): ShortcutDocument {
  const schemaVersion =
    runtime === "desktop" && (platform === "macos" || platform === "windows")
      ? 2
      : document["schemaVersion"];
  const profile = `${runtime}:${platform}` as const;
  let overrides = { ...document["profiles"][profile] };
  switch (edit["type"]) {
    case "set":
      overrides[edit["id"]] = edit["binding"];
      break;
    case "reset": {
      const remaining = { ...overrides };
      delete remaining[edit["id"]];
      overrides = remaining;
      break;
    }
    case "reset-all":
      overrides = {};
      break;
    default:
      throw invalid("Invalid shortcut edit");
  }
  return {
    schemaVersion,
    profiles: { ...document["profiles"], [profile]: overrides },
  };
}

export function parseShortcutEdit(value: unknown): ShortcutEdit {
  if (!record(value)) throw invalid("Invalid shortcut edit");
  if (value["type"] === "reset-all" && Object.keys(value).length === 1) {
    return { type: value["type"] };
  }
  if (typeof value["id"] !== "string" || !commandPattern.test(value["id"])) {
    throw invalid("Invalid shortcut command");
  }
  if (value["type"] === "reset" && Object.keys(value).length === 2) {
    return { type: "reset", id: value["id"] };
  }
  if (value["type"] === "set" && Object.keys(value).length === 3) {
    return { type: "set", id: value["id"], binding: parseBinding(value["binding"]) };
  }
  throw invalid("Invalid shortcut edit");
}

export function parseShortcutDefinitions(
  value: unknown,
): readonly ShortcutDefinition[] {
  if (!Array.isArray(value)) throw invalid("Invalid shortcut catalog");
  const ids = new Set<string>();
  for (const entry of value) {
    if (
      !record(entry) ||
      typeof entry["id"] !== "string" ||
      !commandPattern.test(entry["id"]) ||
      ids.has(entry["id"]) ||
      !record(entry["defaults"]) ||
      Object.keys(entry).some(
        (key) => key !== "id" && key !== "defaults" && key !== "fixed",
      )
    ) {
      throw invalid("Invalid shortcut definition");
    }
    ids.add(entry["id"]);
    if (Object.hasOwn(entry, "fixed")) {
      if (
        !Array.isArray(entry["fixed"]) ||
        entry["fixed"].length === 0 ||
        Object.keys(entry["defaults"]).length > 0
      ) {
        throw invalid("Invalid fixed shortcut definition");
      }
      for (const binding of entry["fixed"]) {
        if (parseBinding(binding) === null) {
          throw invalid("Invalid fixed shortcut binding");
        }
      }
    }
    for (const [profile, candidate] of Object.entries(entry["defaults"])) {
      if (!/^(desktop|web):(macos|windows|linux)$/u.test(profile)) {
        throw invalid("Invalid shortcut profile");
      }
      const binding = parseBinding(candidate);
      if (binding === null) throw invalid("Invalid shortcut default");
    }
  }
  const definitions = value as ShortcutDefinition[];
  for (const runtime of ["desktop", "web"] as const) {
    for (const platform of ["macos", "windows", "linux"] as const) {
      const bindings: NormalizedBinding[] = [];
      for (const entry of definitions) {
        const binding = resolveShortcutDefault(entry, runtime, platform);
        if (binding === undefined) continue;
        const normalized = normalizeBinding(binding, platform);
        if (
          bindings.some((other) => overlappingBindings(other, normalized)) ||
          bindingIssue(normalized, runtime, platform) !== null
        ) {
          throw invalid("Conflicting or reserved shortcut default");
        }
        bindings.push(normalized);
      }
    }
  }
  return definitions;
}
