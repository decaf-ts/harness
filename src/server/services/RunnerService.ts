import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { HarnessError } from "../../shared/errors";
import { DEFAULT_LLM_API_KEY_ENV } from "../../core/llm/LlmService";
import type { CredentialBindingService } from "../../core/scoping/CredentialBindingService";
import {
  DEFAULT_ORGANIZATION_ID,
  type CredentialBindingView,
} from "../../core/scoping/models";
import type { ContributionRegistry } from "../../plugins/contributions/ContributionRegistry";
import type { PluginLoaderService } from "../../plugins/PluginLoaderService";
import type { PluginStatus } from "../../plugins/types";
import type { SettingsService } from "./SettingsService";

export type RunnerHealthState = "healthy" | "degraded" | "unavailable";
export type RunnerAuthState =
  | "authenticated"
  | "missing"
  | "not-required"
  | "unknown";

export interface RunnerCredentialRequirement {
  provider: string;
  key: string;
}

export interface RunnerAuthStatus {
  state: RunnerAuthState;
  required: RunnerCredentialRequirement[];
  present: string[];
  missing: string[];
}

export interface RunnerHealthStatus {
  state: RunnerHealthState;
  reasons: string[];
}

export interface RunnerRegistrationStatus {
  registered: boolean;
  registeredAt: string | null;
}

export interface RunnerAssignmentStatus {
  assigned: boolean;
  assignedAt: string | null;
}

export interface RunnerPluginStatusView {
  installed: boolean;
  id: string | null;
  name: string | null;
  enabled: boolean;
  error: string | null;
}

export interface RunnerView {
  id: string;
  label: string;
  description: string | null;
  capabilities: string[];
  order: number | null;
  pluginId: string | null;
  plugin: RunnerPluginStatusView;
  health: RunnerHealthStatus;
  auth: RunnerAuthStatus;
  registration: RunnerRegistrationStatus;
  assignment: RunnerAssignmentStatus;
}

export interface RunnerCatalogView {
  catalogRevision: number;
  assignedRunnerId: string | null;
  runners: RunnerView[];
}

export interface RunnerMutationOptions {
  organizationId?: string;
}

export interface RunnerServiceDeps {
  contributions: Pick<ContributionRegistry, "catalog">;
  plugins: Pick<PluginLoaderService, "status">;
  settings: Pick<SettingsService, "get" | "update">;
  credentials?: Pick<CredentialBindingService, "list">;
  env?: Record<string, string | undefined>;
}

interface RunnerContribution {
  id: string;
  label?: string;
  description?: string;
  capabilities?: string[];
  order?: number;
  pluginId?: string;
  credentialRequirements?: unknown;
}

interface PersistedRunnerState {
  registered: Record<string, { registeredAt: string }>;
  assignedRunnerId: string | null;
  assignedAt: Record<string, string>;
}

interface RunnerSnapshot {
  contributions: RunnerContribution[];
  statuses: PluginStatus[];
  settingsValues: Record<string, any>;
  persisted: PersistedRunnerState;
  inventory: Set<string> | undefined;
  llmProvider: string | undefined;
  catalogRevision: number;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function normalized(value: string): string {
  return value.trim().toLowerCase();
}

function parseRunnerState(value: unknown): PersistedRunnerState {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, any>)
      : {};
  const registered: Record<string, { registeredAt: string }> = {};
  if (
    record.registered &&
    typeof record.registered === "object" &&
    !Array.isArray(record.registered)
  ) {
    for (const [id, entry] of Object.entries(
      record.registered as Record<string, any>
    )) {
      const registeredAt = text(entry?.registeredAt);
      if (registeredAt) registered[id] = { registeredAt };
    }
  }
  const assignedAt: Record<string, string> = {};
  if (
    record.assignedAt &&
    typeof record.assignedAt === "object" &&
    !Array.isArray(record.assignedAt)
  ) {
    for (const [id, entry] of Object.entries(
      record.assignedAt as Record<string, any>
    )) {
      const timestamp = text(entry);
      if (timestamp) assignedAt[id] = timestamp;
    }
  }
  return {
    registered,
    assignedRunnerId: text(record.assignedRunnerId) ?? null,
    assignedAt,
  };
}

function parseCredentialRequirements(
  value: unknown
): RunnerCredentialRequirement[] {
  if (!Array.isArray(value)) return [];
  const requirements: RunnerCredentialRequirement[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const provider = text(record.provider);
    const key = text(record.key);
    if (provider && key) requirements.push({ provider, key });
  }
  return requirements;
}

function runnerNotFound(id: string): HarnessError {
  return new HarnessError(
    `Runner "${id}" was not found`,
    "RunnerNotFoundError",
    404
  );
}

function runnerUnavailable(id: string, reasons: string[]): HarnessError {
  return new HarnessError(
    `Runner "${id}" is unavailable${reasons.length ? `: ${reasons.join("; ")}` : ""}`,
    "RunnerUnavailableError",
    409
  );
}

function runnerAuthRequired(id: string, missing: string[]): HarnessError {
  return new HarnessError(
    `Runner "${id}" requires credentials before it can be registered: ${missing.join(", ")}`,
    "RunnerAuthRequiredError",
    409
  );
}

export class RunnerService {
  constructor(private readonly deps: RunnerServiceDeps) {}

  async list(
    options: RunnerMutationOptions = {},
    context?: unknown
  ): Promise<RunnerCatalogView> {
    const snapshot = await this.snapshot(options, context);
    const runners = snapshot.contributions.map((contribution) =>
      this.view(contribution, snapshot)
    );
    return {
      catalogRevision: snapshot.catalogRevision,
      assignedRunnerId: snapshot.persisted.assignedRunnerId,
      runners,
    };
  }

  async register(
    id: string,
    options: RunnerMutationOptions = {},
    context?: unknown
  ): Promise<RunnerView> {
    const snapshot = await this.snapshot(options, context);
    const contribution = this.contribution(id, snapshot);
    const current = this.view(contribution, snapshot);
    if (current.health.state === "unavailable") {
      throw runnerUnavailable(id, current.health.reasons);
    }
    if (
      current.auth.state === "missing" ||
      current.auth.state === "unknown"
    ) {
      throw runnerAuthRequired(
        id,
        current.auth.missing.length
          ? current.auth.missing
          : current.auth.required.map((requirement) => requirement.key)
      );
    }
    if (!snapshot.persisted.registered[id]) {
      snapshot.persisted.registered[id] = {
        registeredAt: new Date().toISOString(),
      };
      await this.persist(snapshot, context);
    }
    return this.view(contribution, snapshot);
  }

  async assign(
    id: string,
    assigned: boolean,
    options: RunnerMutationOptions = {},
    context?: unknown
  ): Promise<RunnerView> {
    const snapshot = await this.snapshot(options, context);
    const contribution = this.contribution(id, snapshot);
    const current = this.view(contribution, snapshot);
    if (assigned) {
      if (!snapshot.persisted.registered[id]) {
        throw new HarnessError(
          `Runner "${id}" must be registered before it can be assigned`,
          "RunnerNotRegisteredError",
          409
        );
      }
      if (current.health.state === "unavailable") {
        throw runnerUnavailable(id, current.health.reasons);
      }
      snapshot.persisted.assignedRunnerId = id;
      snapshot.persisted.assignedAt[id] = new Date().toISOString();
      await this.persist(snapshot, context);
    } else if (snapshot.persisted.assignedRunnerId === id) {
      snapshot.persisted.assignedRunnerId = null;
      delete snapshot.persisted.assignedAt[id];
      await this.persist(snapshot, context);
    }
    return this.view(contribution, snapshot);
  }

  private contribution(
    id: string,
    snapshot: RunnerSnapshot
  ): RunnerContribution {
    const key = text(id);
    const match = key
      ? snapshot.contributions.find((entry) => entry.id === key)
      : undefined;
    if (!match) throw runnerNotFound(String(id));
    return match;
  }

  private async snapshot(
    options: RunnerMutationOptions,
    context?: unknown
  ): Promise<RunnerSnapshot> {
    const contributions = this.contributions();
    const statuses = await this.deps.plugins.status(context as any);
    const settings = await this.deps.settings.get(context as any);
    const values =
      settings?.values && typeof settings.values === "object"
        ? settings.values
        : {};
    const organizationId =
      text(options?.organizationId) ?? DEFAULT_ORGANIZATION_ID;
    const inventory = await this.loadInventory(organizationId, context);
    return {
      contributions,
      statuses,
      settingsValues: values,
      persisted: parseRunnerState(values.runners),
      inventory,
      llmProvider: this.resolveLlmProvider(values),
      catalogRevision: this.deps.contributions.catalog().catalogRevision,
    };
  }

  private contributions(): RunnerContribution[] {
    const catalog = this.deps.contributions.catalog();
    const entries = catalog.byKind?.agentRunner ?? [];
    return entries
      .filter(
        (entry) =>
          !!entry &&
          typeof entry === "object" &&
          typeof (entry as RunnerContribution).id === "string"
      )
      .map((entry) => entry as unknown as RunnerContribution)
      .sort(
        (left, right) =>
          (left.order ?? Number.MAX_SAFE_INTEGER) -
            (right.order ?? Number.MAX_SAFE_INTEGER) ||
          left.id.localeCompare(right.id)
      );
  }

  private async loadInventory(
    organizationId: string,
    context?: unknown
  ): Promise<Set<string> | undefined> {
    const credentials = this.credentials();
    if (!credentials) return undefined;
    try {
      const rows: CredentialBindingView[] = await credentials.list(
        "organization",
        undefined,
        organizationId,
        context
      );
      const keys = new Set<string>();
      for (const row of rows ?? []) {
        const key = text(row?.key);
        if (key) keys.add(normalized(key));
        const provider = text(row?.provider);
        if (provider) keys.add(normalized(provider));
      }
      return keys;
    } catch {
      return undefined;
    }
  }

  private credentials():
    | Pick<CredentialBindingService, "list">
    | undefined {
    if (this.deps.credentials) return this.deps.credentials;
    try {
      return Service.get<CredentialBindingService>(
        "harness-credential-bindings"
      );
    } catch {
      return undefined;
    }
  }

  private resolveLlmProvider(
    values: Record<string, any>
  ): string | undefined {
    const configured = text(values?.llm?.provider);
    if (configured) return configured;
    const environment = this.environment();
    return (
      text(environment.HARNESS__LLM__PROVIDER) ??
      text(environment.LLM__PROVIDER)
    );
  }

  private requirementsFor(
    contribution: RunnerContribution,
    provider: string | undefined
  ): RunnerCredentialRequirement[] {
    const explicit = parseCredentialRequirements(
      contribution.credentialRequirements
    );
    if (explicit.length) return explicit;
    const capabilities = Array.isArray(contribution.capabilities)
      ? contribution.capabilities
      : [];
    if (!capabilities.includes("llm")) return [];
    if (!provider || normalized(provider) === "mock") return [];
    const key =
      DEFAULT_LLM_API_KEY_ENV[provider] ??
      `${provider.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY`;
    return [{ provider, key }];
  }

  private authStatus(
    contribution: RunnerContribution,
    snapshot: RunnerSnapshot
  ): RunnerAuthStatus {
    const required = this.requirementsFor(
      contribution,
      snapshot.llmProvider
    );
    if (!required.length) {
      return {
        state: "not-required",
        required: [],
        present: [],
        missing: [],
      };
    }
    if (!snapshot.inventory) {
      return {
        state: "unknown",
        required,
        present: [],
        missing: required.map((requirement) => requirement.key),
      };
    }
    const present: string[] = [];
    const missing: string[] = [];
    for (const requirement of required) {
      if (this.hasCredential(requirement, snapshot)) {
        present.push(requirement.key);
      } else {
        missing.push(requirement.key);
      }
    }
    return {
      state: missing.length ? "missing" : "authenticated",
      required,
      present,
      missing,
    };
  }

  private hasCredential(
    requirement: RunnerCredentialRequirement,
    snapshot: RunnerSnapshot
  ): boolean {
    const inventory = snapshot.inventory ?? new Set<string>();
    if (
      inventory.has(normalized(requirement.key)) ||
      inventory.has(normalized(requirement.provider))
    ) {
      return true;
    }
    const environment = this.environment();
    if (text(environment[requirement.key])) return true;
    if (
      snapshot.llmProvider &&
      normalized(snapshot.llmProvider) === normalized(requirement.provider) &&
      (text(environment.HARNESS__LLM__API_KEY) ||
        text(environment.LLM__API_KEY))
    ) {
      return true;
    }
    const apiKey = text(snapshot.settingsValues?.llm?.apiKey);
    return !!apiKey && normalized(snapshot.llmProvider ?? "") === normalized(requirement.provider);
  }

  private healthStatus(contribution: RunnerContribution, snapshot: RunnerSnapshot): {
    plugin: PluginStatus | undefined;
    health: RunnerHealthStatus;
  } {
    const pluginId = text(contribution.pluginId);
    const plugin = pluginId
      ? snapshot.statuses.find(
          (entry) => entry.id === pluginId || entry.name === pluginId
        )
      : undefined;
    if (!plugin) {
      return {
        plugin,
        health: {
          state: "unavailable",
          reasons: [
            pluginId
              ? `runner plugin "${pluginId}" is not installed`
              : "runner contribution has no owning plugin",
          ],
        },
      };
    }
    if (!plugin.enabled) {
      return {
        plugin,
        health: {
          state: "unavailable",
          reasons: [`runner plugin "${plugin.id}" is disabled`],
        },
      };
    }
    const auth = this.authStatus(contribution, snapshot);
    if (auth.state === "missing") {
      return {
        plugin,
        health: {
          state: "degraded",
          reasons: [`missing credentials: ${auth.missing.join(", ")}`],
        },
      };
    }
    if (auth.state === "unknown") {
      return {
        plugin,
        health: {
          state: "degraded",
          reasons: ["credential inventory is unavailable"],
        },
      };
    }
    if (plugin.error) {
      return {
        plugin,
        health: { state: "degraded", reasons: [plugin.error] },
      };
    }
    return { plugin, health: { state: "healthy", reasons: [] } };
  }

  private view(
    contribution: RunnerContribution,
    snapshot: RunnerSnapshot
  ): RunnerView {
    const pluginId = text(contribution.pluginId) ?? null;
    const { plugin, health } = this.healthStatus(contribution, snapshot);
    const registration = snapshot.persisted.registered[contribution.id];
    const assignedAt = snapshot.persisted.assignedAt[contribution.id] ?? null;
    return {
      id: contribution.id,
      label: text(contribution.label) ?? contribution.id,
      description: text(contribution.description) ?? null,
      capabilities: Array.isArray(contribution.capabilities)
        ? contribution.capabilities.filter(
            (entry): entry is string => typeof entry === "string"
          )
        : [],
      order:
        typeof contribution.order === "number" ? contribution.order : null,
      pluginId,
      plugin: {
        installed: !!plugin,
        id: plugin?.id ?? pluginId,
        name: plugin?.name ?? null,
        enabled: !!plugin?.enabled,
        error: text(plugin?.error) ?? null,
      },
      health,
      auth: this.authStatus(contribution, snapshot),
      registration: {
        registered: !!registration,
        registeredAt: registration?.registeredAt ?? null,
      },
      assignment: {
        assigned: snapshot.persisted.assignedRunnerId === contribution.id,
        assignedAt,
      },
    };
  }

  private async persist(
    snapshot: RunnerSnapshot,
    context?: unknown
  ): Promise<void> {
    try {
      await this.deps.settings.update(
        { runners: snapshot.persisted },
        context as any
      );
    } catch (error: unknown) {
      throw new HarnessError(
        error instanceof Error ? error.message : String(error),
        "RunnerPersistenceError",
        500
      );
    }
  }

  private environment(): Record<string, string | undefined> {
    if (this.deps.env) return this.deps.env;
    const runtime = (
      globalThis as typeof globalThis & {
        process?: { env?: Record<string, string | undefined> };
      }
    ).process;
    return runtime?.env ?? {};
  }
}
