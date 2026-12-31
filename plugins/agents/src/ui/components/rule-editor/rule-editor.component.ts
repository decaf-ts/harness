/**
 * @module harness-agents/ui/components/rule-editor
 * @description The window that creates or edits one rule.
 * @summary Name and text, the switches On and Global for an existing rule, Save stores and
 * closes; a refused save keeps what was typed and says why. Escape, the mask and the close
 * button ask when something changed.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessConfirmService, DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { AGENT_RULES_LIMITS } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import type { AgentRuleView } from "../../../shared/contracts.js";
import { reasonOf, sentence, textOf } from "../../helpers/values";
import { DcfHarnessAgentsRulesService } from "../../services/rules.service";
import { harnessAgentsRuleEditorTheme, type IHarnessAgentsRuleEditorTheme } from "./theme";

/**
 * @description Rule editor window (`ngx-decaf-harness-agents-rule-editor`)
 * @class DcfHarnessAgentsRuleEditorComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-rule-editor",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./rule-editor.component.html",
  styleUrl: "./rule-editor.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsRuleEditorComponent implements IDecafComponent {
  readonly theme = input<Partial<IHarnessAgentsRuleEditorTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsRuleEditorTheme>(() => ({
    ...harnessAgentsRuleEditorTheme,
    ...(this.theme() ?? {}),
  }));
  readonly className = input("");
  readonly uid = input(`dcf-harness-agents-rule-editor-${generateRandomValue()}`);
  readonly locale = model("");
  readonly refreshing = model(false);
  readonly enableDarkMode = input(true);

  /** Whether the window is open (the owner gives it). */
  readonly open = input(false);
  /** The rule being edited; absent when a new rule is created. */
  readonly rule = input<AgentRuleView | undefined>(undefined);
  /** The window closed: saved, cancelled or discarded. */
  readonly closed = output<void>();

  protected readonly state = inject(DcfHarnessAgentsRulesService);
  private readonly translate = inject(TranslateService);
  private readonly confirm = inject(DcfHarnessConfirmService);

  protected readonly shown = linkedSignal(() => this.open());
  protected readonly name = signal("");
  protected readonly text = signal("");
  protected readonly on = signal(true);
  protected readonly global = signal(false);
  protected readonly saving = signal(false);
  protected readonly refused = signal({ name: "", text: "", general: "" });
  protected readonly nameMax = AGENT_RULES_LIMITS.name.max;
  protected readonly textMax = AGENT_RULES_LIMITS.text.max;

  /** Whether this window creates a rule (the new one comes on and not Global). */
  protected readonly creating = computed(() => !this.rule());
  /** Whether what the window holds differs from the rule it opened with. */
  protected readonly dirty = computed(() => {
    const rule = this.rule();
    if (!rule) return this.name().trim().length > 0 || this.text().trim().length > 0;
    return (
      this.name() !== rule.name ||
      this.text() !== rule.text ||
      this.on() !== rule.on ||
      this.global() !== rule.global
    );
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const rule = this.rule();
      untracked(() => {
        this.name.set(rule?.name ?? "");
        this.text.set(rule?.text ?? "");
        this.on.set(rule?.on ?? true);
        this.global.set(rule?.global ?? false);
        this.saving.set(false);
        this.refused.set({ name: "", text: "", general: "" });
        this.state.actionError.set("");
        this.shown.set(true);
      });
    });
  }

  /** Saves the rule: creates it or patches the changed fields. */
  protected async save(): Promise<void> {
    if (this.saving()) return;
    const refusals = {
      name: this.nameRefusal(),
      text: this.textRefusal(),
      general: "",
    };
    if (refusals.name || refusals.text) {
      this.refused.set(refusals);
      return;
    }
    this.refused.set({ name: "", text: "", general: "" });
    this.saving.set(true);
    const rule = this.rule();
    const name = this.name().trim();
    const text = this.text().trim();
    const saved = rule
      ? await this.state.update(rule.id, { name, text, on: this.on(), global: this.global() })
      : await this.state.create({ name, text });
    this.saving.set(false);
    if (saved) this.close();
    else this.refused.set({ name: "", text: "", general: this.state.actionError() });
  }

  protected commitName(event: unknown): void {
    this.name.set(textOf(event));
  }

  protected commitText(event: unknown): void {
    this.text.set(textOf(event));
  }

  protected commitOn(event: unknown): void {
    this.on.set(textOf(event) === "true");
  }

  protected commitGlobal(event: unknown): void {
    this.global.set(textOf(event) === "true");
  }

  /** Cancel: closes without saving and without a question. */
  protected cancel(): void {
    this.close();
  }

  /** Escape, the mask or the close button: asks when something changed. */
  protected async requestClose(): Promise<void> {
    if (this.saving()) return;
    if (!this.dirty()) return this.close();
    const accepted = await this.confirm.discard();
    if (accepted) this.close();
    else this.shown.set(true);
  }

  /** Why the name is refused now, in the language of the page. */
  protected nameRefusal(): string {
    const value = this.name().trim();
    if (value.length < AGENT_RULES_LIMITS.name.min) {
      return this.translate.instant("agents.rules.field.nameRequired");
    }
    if (/[\r\n]/.test(this.name())) return this.translate.instant("agents.rules.field.nameOneLine");
    if (value.length > AGENT_RULES_LIMITS.name.max) {
      return this.translate.instant("agents.rules.field.tooLong", {
        field: this.translate.instant("agents.rules.field.name"),
        max: AGENT_RULES_LIMITS.name.max,
      });
    }
    return "";
  }

  /** Why the text is refused now, in the language of the page. */
  protected textRefusal(): string {
    const value = this.text().trim();
    if (value.length < AGENT_RULES_LIMITS.text.min) {
      return this.translate.instant("agents.rules.field.textRequired");
    }
    if (value.length > AGENT_RULES_LIMITS.text.max) {
      return this.translate.instant("agents.rules.field.tooLong", {
        field: this.translate.instant("agents.rules.field.text"),
        max: AGENT_RULES_LIMITS.text.max,
      });
    }
    return "";
  }

  /** A refusal of the server as one sentence. */
  protected generalError(): string {
    const value = this.refused().general || this.state.actionError();
    return value ? sentence(reasonOf(new Error(value), this.translate)) : "";
  }

  private close(): void {
    this.shown.set(false);
    this.closed.emit();
  }
}
