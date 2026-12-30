/**
 * @module harness-agents/ui/components/rules
 * @description Cards of the Rules tab: the list of rules and the switch of the question card.
 * @summary The list shows each rule with its name, its text, the mark Global, the switch of
 * on/off, Edit, Delete (not on the built-in rule) and Restore default text on the built-in
 * rule, and the total size of the rules that are on and Global. A second card, apart from the
 * list, holds the switch that opens the question card when an answer ends with a question. It
 * opens the editor window and asks before deleting.
 */
import { Component, ChangeDetectionStrategy, OnInit, computed, inject, input, model, signal } from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsDeleteDialogComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  harnessSettingsRowTheme,
} from "@decaf-ts/harness-core/ui";
import { AGENT_ASK_USER_RULE_TEXT } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import type { AgentRuleView } from "../../../shared/contracts.js";
import { globalRulesSize } from "../../helpers/rules";
import { reasonOf, sentence, textOf } from "../../helpers/values";
import { AgentsRulesHeadingHandler } from "../../handlers/rules-heading.handler";
import { DcfHarnessAgentsRulesService } from "../../services/rules.service";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { DcfHarnessAgentsRuleEditorComponent } from "../rule-editor/rule-editor.component";
import { harnessAgentsRulesTheme } from "./theme";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";

/**
 * @description Rules tab cards (`ngx-decaf-harness-agents-rules`)
 * @class DcfHarnessAgentsRulesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-rules",
  standalone: true,
  imports: [
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessAgentsRuleEditorComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsDeleteDialogComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./rules.component.html",
  styleUrl: "./rules.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsRulesComponent implements IDecafComponent, OnInit {
  readonly theme = input<Partial<typeof harnessAgentsRulesTheme>>();
  protected readonly resolvedTheme = computed(() => ({
    ...harnessAgentsRulesTheme,
    ...(this.theme() ?? {}),
  }));
  readonly className = input("");
  readonly uid = input(`dcf-harness-agents-rules-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessAgentsRulesService);
  private readonly transport = inject(AGENTS_TRANSPORT);
  private readonly translate = inject(TranslateService);
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly defaultText = AGENT_ASK_USER_RULE_TEXT;

  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<AgentRuleView | undefined>(undefined);
  protected readonly deleteOpen = signal(false);
  protected readonly pendingDelete = signal<AgentRuleView | undefined>(undefined);
  protected readonly deleting = signal(false);

  protected readonly switchOn = signal(true);
  protected readonly switchLoading = signal(true);
  protected readonly switchError = signal("");
  protected readonly switchSaving = signal(false);
  protected readonly switchSaveError = signal("");

  /** Size of the rules that are on and Global, in characters and approximate tokens. */
  protected readonly size = computed(() => globalRulesSize(this.state.rules()));

  ngOnInit(): void {
    AgentsRulesHeadingHandler.state = { openCreate: () => this.openCreate() };
    void this.state.ensureLoaded();
    void this.loadSwitch();
  }

  /** Opens the editor for a new rule. */
  protected openCreate(): void {
    this.editing.set(undefined);
    this.editorOpen.set(true);
  }

  /** Opens the editor for a rule. */
  protected openEdit(rule: AgentRuleView): void {
    this.editing.set(rule);
    this.editorOpen.set(true);
  }

  /** The editor closed. */
  protected editorClosed(): void {
    this.editorOpen.set(false);
    this.editing.set(undefined);
  }

  /** Turns a rule on or off. */
  protected toggle(rule: AgentRuleView, event: unknown): void {
    void this.state.update(rule.id, { on: textOf(event) === "true" });
  }

  /** Restores the default text of the built-in rule. */
  protected restore(rule: AgentRuleView): void {
    void this.state.restore(rule.id);
  }

  /** Asks before deleting a rule. */
  protected askDelete(rule: AgentRuleView): void {
    if (rule.builtin) return;
    this.pendingDelete.set(rule);
    this.deleteOpen.set(true);
  }

  /** Deletes the rule the question named. */
  protected async confirmDelete(): Promise<void> {
    const rule = this.pendingDelete();
    if (!rule || this.deleting()) return;
    this.deleting.set(true);
    await this.state.remove(rule.id);
    this.deleting.set(false);
    this.deleteOpen.set(false);
    this.pendingDelete.set(undefined);
  }

  /** Name of the delete question's rule. */
  protected pendingName(): string {
    return this.pendingDelete()?.name ?? "";
  }

  /** Accessible name of the switch of a rule. */
  protected toggleLabel(rule: AgentRuleView): string {
    return this.translate.instant("agents.rules.toggleNamed", { name: rule.name });
  }

  /** Saves the question card switch; a failed save keeps the old position and says why. */
  protected async commitSwitch(event: unknown): Promise<void> {
    const next = textOf(event) === "true";
    if (next === this.switchOn() || this.switchSaving()) return;
    const previous = this.switchOn();
    this.switchOn.set(next);
    this.switchSaving.set(true);
    this.switchSaveError.set("");
    try {
      const saved = await this.transport.saveSettings({ questionCardOnQuestion: next });
      this.switchOn.set(saved.questionCardOnQuestion !== false);
    } catch (error: unknown) {
      this.switchOn.set(previous);
      this.switchSaveError.set(sentence(reasonOf(error, this.translate)));
    } finally {
      this.switchSaving.set(false);
    }
  }

  /** Reads the switch from the settings. */
  protected async loadSwitch(): Promise<void> {
    this.switchLoading.set(true);
    this.switchError.set("");
    try {
      const settings = await this.transport.settings();
      this.switchOn.set(settings.questionCardOnQuestion !== false);
    } catch (error: unknown) {
      this.switchError.set(sentence(reasonOf(error, this.translate)));
    } finally {
      this.switchLoading.set(false);
    }
  }
}
