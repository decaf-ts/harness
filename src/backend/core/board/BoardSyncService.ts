import "reflect-metadata";
import { createHash } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { HarnessSecretStore } from "../credentials/secretStore";
import { scrubSensitivePatterns } from "../llm/redaction";
import { DEFAULT_ORGANIZATION_ID } from "../scoping/models";
import type { CredentialBindingService } from "../scoping/CredentialBindingService";
import type { IntegrationBindingService } from "../scoping/IntegrationBindingService";
import type {
  CredentialBindingView,
  EffectiveIntegrationBinding,
  IntegrationBindingView,
} from "../scoping/models";
import { BoardSourceError } from "../task/errors";
import type { BoardSourceRegistry } from "./BoardSourceRegistry";
import {
  BOARD_SOURCE_CONFIG_KEYS,
  readSourceConfig,
  type BoardSourceConfig,
} from "./sources";
import type { BoardIntakeScope } from "./types";

const BUILTIN_SOURCES: ReadonlyArray<{ id: string; title: string }> = [
  { id: "jira", title: "Jira" },
  { id: "github", title: "GitHub" },
];

const MAX_ERROR_CHARS = 300;
const GIVE_KEY_FIRST = "Give the key first";
const GIVE_ADDRESS_AND_KEY_FIRST = "Give the address and the key first";

/**
 * @description One source with its binding, shown by the settings routes.
 * @interface BoardSourceSettingsView
 * @memberOf module:harness
 */
export interface BoardSourceSettingsView {
  sourceId: string;
  title: string;
  /** The plugin of the source is on. */
  on: boolean;
  binding?: {
    id: string;
    projectId?: string;
    enabled: boolean;
    config: BoardSourceConfig;
    keySaved: boolean;
  };
  last?: { at: number; ok: boolean; why?: string };
  /** Names of status seen in the tickets of this source. */
  statuses: string[];
}

/**
 * @description Input of one source settings save.
 * @interface BoardSourceSaveInput
 * @memberOf module:harness
 */
export interface BoardSourceSaveInput {
  projectId?: string;
  enabled: boolean;
  config: unknown;
  key?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalProjectId(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") {
    throw new BoardSourceError('The "projectId" field must be a string');
  }
  const trimmed = value.trim();
  if (!trimmed.length) return undefined;
  if (trimmed.length > 120) {
    throw new BoardSourceError(
      'The "projectId" field must be at most 120 characters'
    );
  }
  return trimmed;
}

/**
 * @description Owner of the settings and the talk with the ticket sources.
 * @summary Keeps the configuration of each source in its integration binding
 * and its key in the secret vault under `<SOURCE>_BOARD_<8>`, the first eight
 * hex of the sha256 of the binding id. Answers the settings of Jira, GitHub
 * and every other registered source, saves and forgets them, and tests a
 * connection without creating anything.
 * @class BoardSyncService
 * @extends Service
 * @category Board
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 *
 * const sync = Service.get<BoardSyncService>("harness-board-sync");
 * const lines = await sync.settings({ projectId });
 * ```
 */
@service("harness-board-sync")
export class BoardSyncService extends Service {
  constructor() {
    super();
  }

  private sources(): BoardSourceRegistry {
    return Service.get<BoardSourceRegistry>("harness-board-sources");
  }

  private integrations(): IntegrationBindingService {
    return Service.get<IntegrationBindingService>(
      "harness-integration-bindings"
    );
  }

  private credentials(): CredentialBindingService {
    return Service.get<CredentialBindingService>(
      "harness-credential-bindings"
    );
  }

  private vault(): HarnessSecretStore {
    return Service.get<HarnessSecretStore>("harness-secret-store");
  }

  private sourceName(sourceId: string, bindingId: string): string {
    const digest = createHash("sha256")
      .update(bindingId)
      .digest("hex")
      .slice(0, 8)
      .toUpperCase();
    return `${sourceId.toUpperCase()}_BOARD_${digest}`;
  }

  private knownSource(sourceId: string): string {
    const id = typeof sourceId === "string" ? sourceId.trim() : "";
    if (!id) {
      throw new BoardSourceError("A board source id is required", 404);
    }
    if (
      BUILTIN_SOURCES.some((entry) => entry.id === id) ||
      this.sources().get(id)
    ) {
      return id;
    }
    throw new BoardSourceError(`Unknown board source "${id}"`, 404);
  }

  private titleOf(sourceId: string): string {
    const builtin = BUILTIN_SOURCES.find((entry) => entry.id === sourceId);
    if (builtin) return builtin.title;
    return this.sources().get(sourceId)?.title ?? sourceId;
  }

  private visibleSources(): Array<{ id: string; title: string }> {
    const registered = this.sources()
      .list()
      .filter((entry) => !BUILTIN_SOURCES.some((builtin) => builtin.id === entry.id))
      .map((entry) => ({ id: entry.id, title: entry.title }));
    return [...BUILTIN_SOURCES, ...registered];
  }

  private configOf(raw: unknown): BoardSourceConfig {
    try {
      return readSourceConfig(raw);
    } catch {
      const source = isRecord(raw) ? raw : {};
      const known = Object.fromEntries(
        Object.entries(source).filter(([key]) =>
          BOARD_SOURCE_CONFIG_KEYS.includes(key)
        )
      );
      try {
        return readSourceConfig(known);
      } catch {
        return readSourceConfig({});
      }
    }
  }

  private async rowsOf(
    scopeType: "project" | "organization",
    scopeId: string,
    ...args: MaybeContextualArg<any>
  ): Promise<IntegrationBindingView[]> {
    try {
      return await this.integrations().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
    } catch {
      return [];
    }
  }

  private async viewOf(
    sourceId: string,
    title: string,
    binding: IntegrationBindingView | undefined
  ): Promise<BoardSourceSettingsView> {
    const view: BoardSourceSettingsView = {
      sourceId,
      title,
      on: Boolean(this.sources().get(sourceId)),
      statuses: [],
    };
    if (!binding) return view;
    const name = this.sourceName(sourceId, binding.id);
    const keySaved = await this.vault()
      .exists(name)
      .catch(() => false);
    view.binding = {
      id: binding.id,
      ...(binding.scopeType === "project"
        ? { projectId: binding.scopeId }
        : {}),
      enabled: binding.enabled !== false,
      config: this.configOf(binding.config),
      keySaved,
    };
    return view;
  }

  private masked(message: unknown, secret?: string): string {
    let text = message instanceof Error ? message.message : String(message ?? "");
    if (secret && secret.length) {
      text = text.split(secret).join("***");
    }
    return scrubSensitivePatterns(text).slice(0, MAX_ERROR_CHARS);
  }

  /**
   * @description Settings of every source in a scope.
   * @summary Always answers `jira` and `github`, then any other registered
   * source. `binding` is the project's own when a project is asked and it has
   * one, else the organization's (with no `projectId`); when no project is
   * asked, the organization's.
   * @param {{ projectId?: string }} [scope] - project whose settings are asked; absent asks the organization.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardSourceSettingsView[]>} one line per source.
   */
  async settings(
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSourceSettingsView[]> {
    await this.logCtx(args, "settings", true);
    const projectId = optionalProjectId(scope.projectId);
    const organization = await this.rowsOf(
      "organization",
      DEFAULT_ORGANIZATION_ID,
      ...args
    );
    const project = projectId
      ? await this.rowsOf("project", projectId, ...args)
      : [];
    const lines: BoardSourceSettingsView[] = [];
    for (const source of this.visibleSources()) {
      const binding =
        project.find(
          (row) => row.provider.toLowerCase() === source.id.toLowerCase()
        ) ??
        organization.find(
          (row) => row.provider.toLowerCase() === source.id.toLowerCase()
        );
      lines.push(
        await this.viewOf(source.id, source.title, binding)
      );
    }
    return lines;
  }

  /**
   * @description Save the settings of one source in a scope.
   * @summary Checks the whole input first, then creates the integration
   * binding disabled when it is new (its id gives the name of the key), stores
   * the key in the vault under `<SOURCE>_BOARD_<8>`, creates or reuses the
   * credential binding with `secretRef:<name>`, links it and writes the
   * config, and only at the end writes `enabled`. A failure in the middle
   * leaves `enabled` as it was. `enabled: true` with no key saved refuses with
   * `400` "Give the key first".
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {BoardSourceSaveInput} input - scope, enabled, config and optional key.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<BoardSourceSettingsView>} the saved line.
   * @throws {BoardSourceError} `404` unknown source, `400` invalid input or a failed write (masked and cut at 300 characters).
   */
  async save(
    sourceId: string,
    input: BoardSourceSaveInput,
    ...args: MaybeContextualArg<any>
  ): Promise<BoardSourceSettingsView> {
    await this.logCtx(args, "save", true);
    const keyForMask =
      isRecord(input) && typeof input.key === "string" ? input.key.trim() : undefined;
    try {
      const id = this.knownSource(sourceId);
      if (!isRecord(input)) {
        throw new BoardSourceError("The source settings must be an object");
      }
      const projectId = optionalProjectId(input.projectId);
      if (typeof input.enabled !== "boolean") {
        throw new BoardSourceError('The "enabled" field must be true or false');
      }
      const config = readSourceConfig(input.config);
      let key: string | undefined;
      if (input.key !== undefined && input.key !== null) {
        if (typeof input.key !== "string") {
          throw new BoardSourceError('The "key" field must be a string');
        }
        key = input.key.trim();
        if (key.length < 1 || key.length > 4000) {
          throw new BoardSourceError(
            'The "key" field must be 1 to 4000 characters'
          );
        }
      }
      const scopeType = projectId ? "project" : "organization";
      const scopeId = projectId ?? DEFAULT_ORGANIZATION_ID;
      const rows = await this.integrations().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      let binding = rows.find(
        (row) => row.provider.toLowerCase() === id.toLowerCase()
      );
      const existingName = binding
        ? this.sourceName(id, binding.id)
        : undefined;
      if (input.enabled && !key) {
        const saved = existingName
          ? await this.vault().exists(existingName)
          : false;
        if (!saved) {
          throw new BoardSourceError(GIVE_KEY_FIRST);
        }
      }
      if (!binding) {
        binding = await this.integrations().create(
          scopeType,
          projectId,
          {
            provider: id,
            config: {},
            enabled: false,
            organizationId: DEFAULT_ORGANIZATION_ID,
          },
          ...args
        );
      }
      const name = this.sourceName(id, binding.id);
      if (key) {
        await this.vault().store(name, key);
      }
      let credential = await this.credentialByKey(
        scopeType,
        scopeId,
        name,
        ...args
      );
      if (!credential) {
        credential = await this.credentials().create(
          scopeType,
          projectId,
          {
            key: name,
            secretRef: `secretRef:${name}`,
            description: `Board source ${id}`,
            organizationId: DEFAULT_ORGANIZATION_ID,
          },
          ...args
        );
      }
      const linked = await this.integrations().update(
        binding.id,
        { credentialBindingId: credential.id, config },
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const saved =
        linked.enabled === input.enabled
          ? linked
          : await this.integrations().update(
              binding.id,
              { enabled: input.enabled },
              DEFAULT_ORGANIZATION_ID,
              ...args
            );
      return await this.viewOf(id, this.titleOf(id), saved);
    } catch (error: unknown) {
      if (error instanceof BoardSourceError && error.code === 404 && !keyForMask) {
        throw new BoardSourceError(this.masked(error.message), 404);
      }
      const code =
        typeof (error as { code?: unknown })?.code === "number"
          ? (error as { code: number }).code
          : 400;
      throw new BoardSourceError(
        this.masked(error, keyForMask),
        code >= 400 && code < 600 ? code : 400
      );
    }
  }

  private async credentialByKey(
    scopeType: "project" | "organization",
    scopeId: string,
    key: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CredentialBindingView | undefined> {
    try {
      const rows = await this.credentials().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      return rows.find(
        (row) => row.key.toLowerCase() === key.toLowerCase()
      );
    } catch {
      return undefined;
    }
  }

  /**
   * @description Forget the connection of one source in a scope.
   * @summary Deletes the integration binding, the credential binding and the
   * key of the vault. The cards already imported stay.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {{ projectId?: string }} [scope] - project whose connection is forgotten; absent is the organization.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ removed: boolean }>} whether a binding existed.
   * @throws {BoardSourceError} `404` unknown source or a failed delete (masked and cut).
   */
  async forget(
    sourceId: string,
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ removed: boolean }> {
    await this.logCtx(args, "forget", true);
    const id = this.knownSource(sourceId);
    try {
      const projectId = optionalProjectId(scope.projectId);
      const scopeType = projectId ? "project" : "organization";
      const scopeId = projectId ?? DEFAULT_ORGANIZATION_ID;
      const rows = await this.integrations().list(
        scopeType,
        scopeId,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const binding = rows.find(
        (row) => row.provider.toLowerCase() === id.toLowerCase()
      );
      if (!binding) return { removed: false };
      const name = this.sourceName(id, binding.id);
      await this.integrations().delete(
        binding.id,
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      if (binding.credentialBindingId) {
        try {
          await this.credentials().delete(
            binding.credentialBindingId,
            DEFAULT_ORGANIZATION_ID,
            ...args
          );
        } catch {
          // The credential may already be gone; the key still goes.
        }
      } else {
        const credential = await this.credentialByKey(
          scopeType,
          scopeId,
          name,
          ...args
        );
        if (credential) {
          try {
            await this.credentials().delete(
              credential.id,
              DEFAULT_ORGANIZATION_ID,
              ...args
            );
          } catch {
            // The credential may already be gone.
          }
        }
      }
      await this.vault().delete(name);
      return { removed: true };
    } catch (error: unknown) {
      if (error instanceof BoardSourceError && error.code === 404) {
        throw new BoardSourceError(this.masked(error.message), 404);
      }
      const code =
        typeof (error as { code?: unknown })?.code === "number"
          ? (error as { code: number }).code
          : 400;
      throw new BoardSourceError(
        this.masked(error),
        code >= 400 && code < 600 ? code : 400
      );
    }
  }

  /**
   * @description Test the connection of one source in a scope.
   * @summary Calls the provider `check` of the source with the binding of the
   * scope. No binding or no key saved answers `ok: false` with "Give the
   * address and the key first". It creates nothing, and the reason it answers
   * is masked and cut at 300 characters.
   * @param {string} sourceId - `jira`, `github` or a registered source.
   * @param {{ projectId?: string }} [scope] - project whose connection is tested; absent is the organization.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<{ ok: boolean; why?: string }>} whether the source answered.
   * @throws {BoardSourceError} `404` unknown source.
   */
  async test(
    sourceId: string,
    scope: { projectId?: string } = {},
    ...args: MaybeContextualArg<any>
  ): Promise<{ ok: boolean; why?: string }> {
    await this.logCtx(args, "test", true);
    const id = this.knownSource(sourceId);
    let secret: string | undefined;
    try {
      const projectId = optionalProjectId(scope.projectId);
      const organization = await this.rowsOf(
        "organization",
        DEFAULT_ORGANIZATION_ID,
        ...args
      );
      const project = projectId
        ? await this.rowsOf("project", projectId, ...args)
        : [];
      const binding =
        project.find(
          (row) => row.provider.toLowerCase() === id.toLowerCase()
        ) ??
        organization.find(
          (row) => row.provider.toLowerCase() === id.toLowerCase()
        );
      if (!binding) {
        return { ok: false, why: GIVE_ADDRESS_AND_KEY_FIRST };
      }
      const name = this.sourceName(id, binding.id);
      const keySaved = await this.vault().exists(name);
      if (!keySaved) {
        return { ok: false, why: GIVE_ADDRESS_AND_KEY_FIRST };
      }
      const provider = this.sources().get(id);
      if (!provider) {
        return { ok: false, why: "The source plugin is off" };
      }
      if (typeof provider.check !== "function") {
        return { ok: false, why: "This source cannot be tested" };
      }
      try {
        secret = await this.vault().retrieve(name);
      } catch {
        secret = undefined;
      }
      let credential: CredentialBindingView | undefined;
      if (binding.credentialBindingId) {
        try {
          credential = await this.credentials().get(
            binding.credentialBindingId,
            DEFAULT_ORGANIZATION_ID,
            ...args
          );
        } catch {
          credential = undefined;
        }
      }
      if (!credential) {
        credential = await this.credentialByKey(
          binding.scopeType === "project" ? "project" : "organization",
          binding.scopeId,
          name,
          ...args
        );
      }
      const config = this.configOf(binding.config);
      const integration: EffectiveIntegrationBinding = {
        binding: { ...binding, config: binding.config },
        effectiveScope: binding.scopeType,
        sourceId: binding.scopeId,
        ...(credential ? { credential } : {}),
      };
      const intakeScope: BoardIntakeScope = {
        organizationId: DEFAULT_ORGANIZATION_ID,
        ...(projectId ? { projectId } : {}),
        integration,
        ...(credential
          ? {
              credential: {
                binding: credential,
                effectiveScope: credential.scopeType,
                sourceId: credential.scopeId,
              },
            }
          : {}),
        config,
      };
      try {
        await provider.check(intakeScope);
        return { ok: true };
      } catch (error: unknown) {
        return { ok: false, why: this.masked(error, secret) };
      }
    } catch (error: unknown) {
      return { ok: false, why: this.masked(error, secret) };
    }
  }
}
