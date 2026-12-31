import type { LlmCore } from "@decaf-ts/harness/llm";
import type { ProviderContributionLike } from "../../../shared/contracts";
import { ProviderConflictError, ProvidersError } from "../../../shared/errors";
import type { CliView } from "../../shared/contracts";
import type { CliProvider } from "../../shared/models/CliProvider";
import { cliProfileKey } from "../../shared/models/CliProfile";
import { createCliLlmService, type CliLlmServiceClass } from "../CliLlmService";
import type { CliService } from "../CliService";
import { mergeModels } from "../model-list";
import { cliProviderId } from "../../shared/provider-id";

/**
 * @description The models of the CLIs: asked to the program, stored, and offered in the chat
 * @class CliModels
 * @category Providers
 */
export class CliModels {
  private readonly offered = new Map<string, () => void>();
  /** The class that answers for each CLI: one for all its life, as the selector may hold it. */
  private readonly services = new Map<string, CliLlmServiceClass>();

  constructor(private readonly host: CliService) {}

  /**
   * @description Ask a CLI for its models and store them
   * @param {string} cli - id of the CLI.
   * @param {...any} args - optional decaf context arguments.
   * @return {Promise<CliView>} the CLI after it; unchanged while its login waits to be renewed.
   * @throws {ProviderConflictError} (409) when it is off, not installed or not signed in.
   * @throws {ProvidersError} (503) with the reason when the fetch fails or gives no model; the
   * stored list stays.
   */
  async fetch(cli: string, ...args: any[]): Promise<CliView> {
    const { label } = this.host.known(cli);
    if (!(await this.host.row(cli, ...args)).on) {
      throw new ProviderConflictError(`${label} is turned off`);
    }
    const { config, status } = await this.host.ready(cli, undefined, ...args);
    if (!status.stale) {
      // One question at a time to a login, the quota included.
      const fetched = await this.host.alone(`ask.${cliProfileKey(cli, config.profile)}`, () =>
        this.host.known(cli).driver.models(config)
      );
      // An empty answer would remove every stored model, with its switch.
      if (!fetched.length) {
        throw new ProvidersError(
          `${this.host.known(cli).label} announced no model`,
          "CliProcessError",
          503
        );
      }
      await this.host.save(cli, (row) => ({ models: mergeModels(row.models, fetched) }), ...args);
    }
    return this.host.get(cli, ...args);
  }

  /**
   * @description Offer the models of a CLI in the chat, or take them out
   * @summary Called after every change of the row. The contribution carries its service: the
   * selector binds a registered adapter only to a provider with an address, which a CLI has not.
   * @param {CliProvider} row - the row as stored.
   * @return {void}
   * @throws {ProviderConflictError} (409) when a provider of the user has the id.
   */
  offer(row: CliProvider): void {
    this.withdraw(row.id);
    const { llmCore, registerLlmProvider } = this.host.deps;
    const models = row.models.filter(({ enabled }) => enabled !== false);
    if (!row.on || !models.length || !llmCore || !registerLlmProvider) return;
    this.requireFree(row.id);
    const driverVision = this.host.known(row.id).driver.vision === true;
    const contribution: ProviderContributionLike = {
      kind: "llm-provider",
      id: cliProviderId(row.id),
      label: this.host.known(row.id).label,
      models: models.map(({ id }) => id),
      defaultModel: models[0].id,
      modelSettings: Object.fromEntries(
        models.map(({ id, reasoningEfforts, vision }) => [
          id,
          {
            vision: vision ?? driverVision,
            ...(reasoningEfforts?.length ? { efforts: [...reasoningEfforts] } : {}),
          },
        ])
      ),
      contextWindows: Object.fromEntries(
        models.flatMap(({ id, contextWindow }) => (contextWindow ? [[id, contextWindow]] : []))
      ),
      service: this.serviceOf(row.id, llmCore),
      pluginId: this.host.deps.pluginId ?? "providers",
      ownTools: true,
      ...(this.host.known(row.id).driver.hostTools ? { hostTools: true } : {}),
    };
    this.offered.set(row.id, registerLlmProvider(contribution));
  }

  /**
   * @description Take back a saved default that names a CLI
   * @summary The providers plugin reads the saved default before the CLIs offer their models, so
   * one of a CLI is refused then, and also while the CLI is off. Read again after the offer, at the
   * start and when a CLI is turned on, and only when it names a CLI.
   * @return {Promise<void>}
   */
  async restoreDefault(): Promise<void> {
    const { llm } = this.host.deps;
    if (!this.offered.size || llm?.defaultSelectionSnapshot) return;
    const selection = await llm?.loadDefaultSelection?.();
    if (selection && [...this.offered.keys()].some((cli) => cliProviderId(cli) === selection.provider)) {
      await llm?.selectProvider?.(selection.provider, { model: selection.model });
    }
  }

  private serviceOf(cli: string, llmCore: LlmCore): CliLlmServiceClass {
    const service = this.services.get(cli) ?? createCliLlmService(llmCore, cli, this.host);
    this.services.set(cli, service);
    return service;
  }

  /**
   * @description Refuse a CLI whose provider id is of a provider of the user
   * @param {string} cli - id of the CLI.
   * @return {void}
   * @throws {ProviderConflictError} (409) when it is taken.
   */
  requireFree(cli: string): void {
    const id = cliProviderId(cli);
    const taken = this.host.deps.llm?.providers().some((provider) => provider.id === id);
    if (taken && !this.offered.has(cli)) {
      throw new ProviderConflictError(`Remove the provider "${id}" first: this CLI uses its id`);
    }
  }

  /**
   * @description Take the models of a CLI out of the chat
   * @param {string} [cli] - id of the CLI; all of them when absent.
   * @return {void}
   */
  withdraw(cli?: string): void {
    for (const id of cli === undefined ? [...this.offered.keys()] : [cli]) {
      this.offered.get(id)?.();
      this.offered.delete(id);
    }
  }
}
