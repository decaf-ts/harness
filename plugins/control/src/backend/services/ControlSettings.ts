/**
 * @description Settings catalog that exposes the host general, workspace and voice settings to the control protocol.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import {
  controlError,
  createSettingDescriptor,
  isProtectedSettingKey,
  type ControlSettingDescriptor,
} from "@decaf-ts/integrations/control";

type FieldMap = Record<string, unknown>;

const GENERAL_ALLOWED: Record<string, unknown[]> = {
  language: ["default", "en", "pt", ""],
  workDetail: ["standard", "detailed", "verbose"],
  busySend: ["queue", "interrupt"],
  sideMenu: ["button", "hover", "open"],
  connection: ["sse", "websocket"],
};

const PROTECTED_SETTING_FIELDS = new Set([
  "sessionpermission",
  "commandenvfilter",
  "permission",
  "permissions",
  "permissionpreset",
  "permissionpresets",
  "preset",
  "presets",
  "approval",
  "approvals",
  "approvalmode",
  "approvalpolicy",
  "approvalrequired",
  "security",
  "securitymode",
  "host",
  "hostcontrol",
  "hostcontrolflags",
  "remoteaccess",
  "startwithcomputer",
  "closetotray",
  "videoacceleration",
]);

function isControlProtectedSettingKey(key: string): boolean {
  if (isProtectedSettingKey(key)) return true;
  return key
    .split(".")
    .map((segment) => segment.trim().toLowerCase().replace(/[^a-z0-9]/g, ""))
    .some((segment) => PROTECTED_SETTING_FIELDS.has(segment));
}

const WORKSPACE_ALLOWED: Record<string, unknown[]> = {
  sidebarCollapse: ["icons", "hidden"],
  sidebarActions: ["icons", "list"],
  archiveRetention: ["7", "14", "30", "60", "90"],
};

const VOICE_ALLOWED: Record<string, unknown[]> = {
  backend: ["browser", "whisper", "parakeet", "native", "remote"],
  language: ["auto", "en", "de", "fr", "es", "it", "nl", "pl", "pt"],
  shortcutMode: ["toggle", "hold"],
  desktopDisplay: ["floating", "docked"],
  whisperModel: ["", "tiny", "base", "small", "medium", "large", "turbo"],
  gpuVariant: ["", "cuda", "vulkan"],
};

const SECTION_TITLES: Record<string, string> = {
  general: "General",
  workspace: "Workspace",
  voice: "Voice",
};

function valueType(value: unknown): ControlSettingDescriptor["type"] {
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  if (Array.isArray(value)) return "array";
  if (value !== null && typeof value === "object") return "object";
  return "string";
}

function serviceOf<T = any>(key: string): T | undefined {
  try {
    return Service.get(key) as T;
  } catch {
    return undefined;
  }
}

function plainValues(value: unknown): FieldMap {
  if (!value || typeof value !== "object") return {};
  const out: FieldMap = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key === "id" || key === "updatedAt") continue;
    if (typeof entry === "function") continue;
    out[key] = entry;
  }
  return out;
}

/**
 * @description A setting key resolved to its host service and field
 * @interface ResolvedSetting
 * @category Control
 */
export interface ResolvedSetting {
  key: string;
  serviceKey: string;
  service: any;
  field: string;
  surface: "general" | "workspace" | "voice";
  descriptor: ControlSettingDescriptor;
}

/**
 * @description Catalog of control-writable host settings
 * @summary Reads the `harness-general-settings`, `harness-workspace-settings`,
 * and `harness-voice-settings` services to build validated setting descriptors,
 * resolves short or qualified setting keys, validates values against enum or
 * type rules, and reads/writes the owning service field. Protected keys are
 * always marked non-writable and refused by {@link resolve}.
 * @class ControlSettingsCatalog
 * @category Control
 */
export class ControlSettingsCatalog {
  private descriptors = new Map<string, ControlSettingDescriptor>();

  /**
   * Rebuilds the descriptor catalog from the currently registered settings services.
   * @summary Reads each host settings row when its service is available,
   * applying the per-surface enum allowlists; unavailable services are skipped
   * so the catalog can be refreshed before those services are ready.
   * @return {Promise<ControlSettingDescriptor[]>} the refreshed descriptors.
   * @function refresh
   */
  async refresh(): Promise<ControlSettingDescriptor[]> {
    const next = new Map<string, ControlSettingDescriptor>();
    const merge = (
      surface: "general" | "workspace" | "voice",
      serviceKey: string,
      row: unknown,
      allowed: Record<string, unknown[]>
    ): void => {
      for (const [field, value] of Object.entries(plainValues(row))) {
        const key = `${surface}.${field}`;
        const protectedKey =
          isProtectedSettingKey(field) ||
          isProtectedSettingKey(key) ||
          isControlProtectedSettingKey(field) ||
          isControlProtectedSettingKey(key);
        const values = allowed[field];
        const descriptor = createSettingDescriptor({
          key,
          title: `${SECTION_TITLES[surface]} ${field}`,
          description: `Registered ${surface} setting ${field}`,
          type: values ? "enum" : valueType(value),
          ...(values ? { values: [...values] } : {}),
          controlWritable: !protectedKey,
          protected: protectedKey,
          ...(protectedKey ? { reason: "protected setting" } : {}),
        });
        next.set(key, descriptor);
      }
    };
    const general = serviceOf("harness-general-settings");
    if (general && typeof general.get === "function") {
      try {
        merge("general", "harness-general-settings", await general.get(), GENERAL_ALLOWED);
      } catch {
        // service not ready
      }
    }
    const workspace = serviceOf("harness-workspace-settings");
    if (workspace && typeof workspace.get === "function") {
      try {
        merge(
          "workspace",
          "harness-workspace-settings",
          await workspace.get(),
          WORKSPACE_ALLOWED
        );
      } catch {
        // service not ready
      }
    }
    const voice = serviceOf("harness-voice-settings");
    if (voice && typeof voice.get === "function") {
      try {
        merge("voice", "harness-voice-settings", await voice.get(), VOICE_ALLOWED);
      } catch {
        // service not ready
      }
    }
    this.descriptors = next;
    return [...next.values()];
  }

  /**
   * Looks up a descriptor in the last refreshed catalog.
   * @param {string} key - the qualified setting key (for example `general.language`).
   * @return {ControlSettingDescriptor | undefined} the descriptor, when present.
   * @function get
   */
  get(key: string): ControlSettingDescriptor | undefined {
    return this.descriptors.get(key);
  }

  /**
   * Refreshes and optionally prefix-filters the setting descriptors.
   * @param {string} [prefix] - optional key prefix filter.
   * @return {Promise<ControlSettingDescriptor[]>} the matching descriptors.
   * @function list
   */
  async list(prefix?: string): Promise<ControlSettingDescriptor[]> {
    const descriptors = await this.refresh();
    return prefix
      ? descriptors.filter((descriptor) => descriptor.key.startsWith(prefix))
      : descriptors;
  }

  private candidateKeys(key: string): string[] {
    if (key.includes(".")) return [key];
    const matches: string[] = [];
    for (const existing of this.descriptors.keys()) {
      if (existing.endsWith(`.${key}`)) matches.push(existing);
    }
    return matches.length === 1 ? matches : [key];
  }

  /**
   * Resolves a qualified or unambiguous short setting key to its host service and field.
   * @summary Refreshes the catalog, rejects unknown/ambiguous/protected/read-only
   * keys with the matching control error code, and returns the service, field,
   * surface and descriptor needed to read or write the setting.
   * @param {string} key - qualified key or unique field suffix.
   * @return {Promise<ResolvedSetting>} the resolved setting binding.
   * @throws {ControlError} `VALIDATION`, `CONFLICT`, `CAPABILITY_NOT_ALLOWED`,
   * `POLICY_DENIED`, or `CAPABILITY_UNAVAILABLE`.
   * @function resolve
   */
  async resolve(key: string): Promise<ResolvedSetting> {
    if (typeof key !== "string" || !key.trim()) {
      throw controlError("VALIDATION", "settings.set requires a setting key");
    }
    if (isControlProtectedSettingKey(key.trim())) {
      throw controlError("POLICY_DENIED", "setting is protected", {
        key: key.trim(),
        reasonCode: "PROTECTED_SETTING",
      });
    }
    await this.refresh();
    const candidates = this.candidateKeys(key.trim());
    if (candidates.length !== 1) {
      if (candidates.length > 1) {
        throw controlError("CONFLICT", "setting key is ambiguous", {
          key,
          candidates,
        });
      }
      throw controlError("CAPABILITY_NOT_ALLOWED", "unknown setting key", {
        key,
      });
    }
    const resolvedKey = candidates[0];
    const descriptor = this.descriptors.get(resolvedKey);
    if (!descriptor) {
      throw controlError("CAPABILITY_NOT_ALLOWED", "unknown setting key", {
        key,
      });
    }
    if (
      descriptor.protected === true ||
      isProtectedSettingKey(resolvedKey) ||
      isControlProtectedSettingKey(resolvedKey)
    ) {
      throw controlError("POLICY_DENIED", "setting is protected", {
        key: resolvedKey,
        reasonCode: "PROTECTED_SETTING",
      });
    }
    if (descriptor.controlWritable !== true) {
      throw controlError(
        "CAPABILITY_NOT_ALLOWED",
        "setting is not control-writable",
        { key: resolvedKey }
      );
    }
    const [surface, ...rest] = resolvedKey.split(".");
    const field = rest.join(".");
    const serviceKey =
      surface === "general"
        ? "harness-general-settings"
        : surface === "workspace"
          ? "harness-workspace-settings"
          : "harness-voice-settings";
    const service = serviceOf(serviceKey);
    if (!service) {
      throw controlError("CAPABILITY_UNAVAILABLE", "settings service is unavailable", {
        key: resolvedKey,
        service: serviceKey,
      });
    }
    return {
      key: resolvedKey,
      serviceKey,
      service,
      field,
      surface: surface as ResolvedSetting["surface"],
      descriptor,
    };
  }

  /**
   * Validates and coerces a candidate value for a setting descriptor.
   * @summary Enum descriptors require one of the declared values; typed
   * descriptors accept their native value plus numeric/boolean string coercion
   * where safe, and raise a `VALIDATION` control error otherwise.
   * @param {ControlSettingDescriptor} descriptor - the target setting descriptor.
   * @param {unknown} value - the candidate value.
   * @return {unknown} the validated (and possibly coerced) value.
   * @function validate
   */
  validate(descriptor: ControlSettingDescriptor, value: unknown): unknown {
    const type = descriptor.type;
    if (Array.isArray(descriptor.values) && descriptor.values.length > 0) {
      if (!descriptor.values.includes(value)) {
        throw controlError("VALIDATION", "value is not allowed for setting", {
          key: descriptor.key,
          allowed: descriptor.values,
        });
      }
      return value;
    }
    switch (type) {
      case "boolean": {
        if (typeof value === "boolean") return value;
        if (value === "true") return true;
        if (value === "false") return false;
        throw controlError("VALIDATION", "setting expects a boolean value", {
          key: descriptor.key,
        });
      }
      case "number": {
        if (typeof value === "number" && Number.isFinite(value)) return value;
        if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
          return Number(value);
        }
        throw controlError("VALIDATION", "setting expects a numeric value", {
          key: descriptor.key,
        });
      }
      case "string": {
        if (typeof value === "string") return value;
        throw controlError("VALIDATION", "setting expects a string value", {
          key: descriptor.key,
        });
      }
      case "array": {
        if (Array.isArray(value)) return value;
        throw controlError("VALIDATION", "setting expects an array value", {
          key: descriptor.key,
        });
      }
      case "object": {
        if (value !== null && typeof value === "object" && !Array.isArray(value)) {
          return value;
        }
        throw controlError("VALIDATION", "setting expects an object value", {
          key: descriptor.key,
        });
      }
      default:
        return value;
    }
  }

  /**
   * Reads the current value of a resolved setting from its host service.
   * @param {ResolvedSetting} resolved - the resolved setting binding.
   * @return {Promise<unknown>} the current field value, or `undefined` when absent.
   * @function currentValue
   */
  async currentValue(resolved: ResolvedSetting): Promise<unknown> {
    const current = plainValues(await resolved.service.get());
    return current[resolved.field];
  }

  /**
   * Writes a setting value through its host service.
   * @summary General and workspace settings are written with `save`; voice
   * settings are written with `update`. Host errors are wrapped as `VALIDATION`
   * unless they already carry a control error code.
   * @param {ResolvedSetting} resolved - the resolved setting binding.
   * @param {unknown} value - the value to write.
   * @return {Promise<unknown>} the persisted field value returned by the host service.
   * @function write
   */
  async write(resolved: ResolvedSetting, value: unknown): Promise<unknown> {
    if (
      resolved.descriptor.protected === true ||
      isProtectedSettingKey(resolved.key) ||
      isControlProtectedSettingKey(resolved.key)
    ) {
      throw controlError("POLICY_DENIED", "setting is protected", {
        key: resolved.key,
        reasonCode: "PROTECTED_SETTING",
      });
    }
    if (resolved.surface === "general" && typeof resolved.service.save !== "function") {
      throw controlError("CAPABILITY_UNAVAILABLE", "general settings cannot be saved", {
        key: resolved.key,
      });
    }
    if (resolved.surface === "workspace" && typeof resolved.service.save !== "function") {
      throw controlError("CAPABILITY_UNAVAILABLE", "workspace settings cannot be saved", {
        key: resolved.key,
      });
    }
    if (resolved.surface === "voice" && typeof resolved.service.update !== "function") {
      throw controlError("CAPABILITY_UNAVAILABLE", "voice settings cannot be saved", {
        key: resolved.key,
      });
    }
    try {
      const patch = { [resolved.field]: value };
      if (resolved.surface === "voice") {
        const saved = await resolved.service.update(patch);
        return plainValues(saved)[resolved.field];
      }
      const saved = await resolved.service.save(patch);
      return plainValues(saved)[resolved.field];
    } catch (error) {
      if (error && (error as { controlCode?: string }).controlCode) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw controlError("VALIDATION", message, { key: resolved.key });
    }
  }
}
