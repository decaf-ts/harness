/**
 * @module harness-agents/ui/services/rules.service
 * @description State and changes of the rules of the agent conversations.
 * @summary Holds the rules read from `GET /agents/rules`, their loading and failure states and
 * the create, edit, turn on/off, restore and delete calls. The service is a root singleton so the
 * Rules tab and the agent editor read the same list; a change it makes lands in that list, and
 * a refusal keeps the reason and changes nothing.
 */
import { Injectable, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import type {
  AgentRuleView,
  CreateAgentRuleRequest,
  UpdateAgentRuleRequest,
} from "../../shared/contracts.js";
import { reasonOf, sentence } from "../helpers/values";
import { AGENTS_TRANSPORT } from "../transport/agents.transport";

/**
 * @description State of the agent rules
 * @class DcfHarnessAgentsRulesService
 * @category Harness UI
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessAgentsRulesService {
  private readonly transport = inject(AGENTS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private inFlight?: Promise<void>;

  /** The rules, the built-in one first. */
  readonly rules = signal<readonly AgentRuleView[]>([]);
  readonly loading = signal(false);
  /** Why the rules could not be read. */
  readonly loadError = signal("");
  /** Why the last change failed, already in the language of the page. */
  readonly actionError = signal("");

  /**
   * @description Read the rules once
   * @return {Promise<void>} resolves once they are read or the failure is kept.
   * @method ensureLoaded
   */
  ensureLoaded(): Promise<void> {
    if (this.rules().length > 0 || this.inFlight) return this.inFlight ?? Promise.resolve();
    return this.load();
  }

  /**
   * @description Read the rules
   * @return {Promise<void>} resolves once they are read or the failure is kept.
   * @method load
   */
  load(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    const done = this.read().finally(() => {
      if (this.inFlight === done) this.inFlight = undefined;
    });
    this.inFlight = done;
    return done;
  }

  private async read(): Promise<void> {
    this.loading.set(true);
    this.loadError.set("");
    try {
      const rows = await this.transport.rules();
      this.rules.set(Array.isArray(rows) ? rows : []);
    } catch (error: unknown) {
      this.loadError.set(sentence(reasonOf(error, this.translate)));
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * @description Create a rule; it comes on and not Global
   * @param {CreateAgentRuleRequest} body - name and text.
   * @return {Promise<AgentRuleView | undefined>} the stored rule, or undefined with the reason kept.
   * @method create
   */
  create(body: CreateAgentRuleRequest): Promise<AgentRuleView | undefined> {
    return this.change(() => this.transport.createRule(body), (created) => {
      this.rules.update((rules) => [...rules.filter((rule) => rule.id !== created.id), created]);
    });
  }

  /**
   * @description Change one rule
   * @param {string} id - the rule id.
   * @param {UpdateAgentRuleRequest} body - the fields to change.
   * @return {Promise<AgentRuleView | undefined>} the rule after the change, or undefined with the reason kept.
   * @method update
   */
  update(id: string, body: UpdateAgentRuleRequest): Promise<AgentRuleView | undefined> {
    return this.change(() => this.transport.updateRule(id, body), (saved) => {
      this.rules.update((rules) => rules.map((rule) => (rule.id === saved.id ? saved : rule)));
    });
  }

  /**
   * @description Restore the default text of the built-in rule
   * @param {string} id - the rule id.
   * @return {Promise<AgentRuleView | undefined>} the rule after the restore, or undefined with the reason kept.
   * @method restore
   */
  restore(id: string): Promise<AgentRuleView | undefined> {
    return this.change(() => this.transport.restoreRule(id), (saved) => {
      this.rules.update((rules) => rules.map((rule) => (rule.id === saved.id ? saved : rule)));
    });
  }

  /**
   * @description Delete a rule
   * @param {string} id - the rule id.
   * @return {Promise<boolean>} whether it was removed.
   * @method remove
   */
  async remove(id: string): Promise<boolean> {
    this.actionError.set("");
    try {
      await this.transport.deleteRule(id);
      this.rules.update((rules) => rules.filter((rule) => rule.id !== id));
      return true;
    } catch (error: unknown) {
      this.actionError.set(sentence(reasonOf(error, this.translate)));
      return false;
    }
  }

  private async change(
    call: () => Promise<AgentRuleView>,
    apply: (saved: AgentRuleView) => void
  ): Promise<AgentRuleView | undefined> {
    this.actionError.set("");
    try {
      const saved = await call();
      apply(saved);
      return saved;
    } catch (error: unknown) {
      this.actionError.set(sentence(reasonOf(error, this.translate)));
      return undefined;
    }
  }
}
