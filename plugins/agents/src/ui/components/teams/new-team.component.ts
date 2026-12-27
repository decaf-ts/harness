/**
 * @module harness-agents/ui/components/teams/new-team
 * @description The window "New team": name, main agent, description, levels and most agents.
 * @summary The main agent starts empty (`Choose an agent`). Escape, the mask and the close button ask
 * before losing what was typed; Cancel closes without a question. With no agent at all the window
 * says to create one first and Create is off.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTextAreaComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { confirmDiscard } from "../../helpers/confirm";
import { DcfHarnessAgentsTeamsService } from "../../services/teams.service";

/**
 * @description New team window (`ngx-decaf-harness-agents-team-new`)
 * @class DcfHarnessAgentsTeamNewComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-team-new",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessModalComponent,
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTextAreaComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./new-team.component.html",
  styleUrl: "./new-team.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsTeamNewComponent implements IDecafComponent {
  /** Theme override (the agent create theme of the class map). */
  readonly theme = input<Record<string, unknown>>();
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-team-new-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessAgentsTeamsService);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly nameField = viewChild<ElementRef<HTMLElement>>("nameField");

  /** The window on screen; the modal writes it false on a user close. */
  protected readonly shown = linkedSignal(() => this.state.newTeam());
  protected readonly name = signal("");
  protected readonly description = signal("");
  protected readonly rootAgentId = signal("");
  protected readonly maxDepth = signal(3);
  protected readonly maxNodes = signal(32);

  /** Whether any field holds something the window would lose. */
  protected readonly dirty = computed(
    () =>
      this.name().trim().length > 0 ||
      this.rootAgentId().length > 0 ||
      this.description().trim().length > 0 ||
      this.maxDepth() !== 3 ||
      this.maxNodes() !== 32
  );
  /** Options of the main agent: every agent profile. */
  protected readonly agentOptions = computed(() =>
    this.state.agents().map((agent) => ({ value: agent.id, text: agent.name }))
  );
  /** Whether there is an agent to be the main one. */
  protected readonly hasAgents = computed(() => this.state.agents().length > 0);
  /** Whether the team may be created. */
  protected readonly canCreate = computed(
    () => this.name().trim().length > 0 && this.rootAgentId().length > 0 && !this.state.saving()
  );

  constructor() {
    effect(() => {
      if (!this.state.newTeam()) return;
      untracked(() => {
        this.name.set("");
        this.description.set("");
        this.rootAgentId.set("");
        this.maxDepth.set(3);
        this.maxNodes.set(32);
        this.shown.set(true);
        setTimeout(() => {
          this.nameField()?.nativeElement.querySelector<HTMLElement>("input")?.focus();
        });
      });
    });
  }

  /** Value of a library field event or a bare value, as text. */
  protected valueOf(value: unknown): string {
    const raw =
      value && typeof value === "object" && "value" in (value as Record<string, unknown>)
        ? (value as { value?: unknown }).value
        : value;
    return raw === null || raw === undefined ? "" : String(raw);
  }

  /** Value of a library number field, at least 1, or the fallback. */
  protected numberOf(value: unknown, fallback: number): number {
    const parsed = Number(this.valueOf(value));
    return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : fallback;
  }

  /** Escape, the mask or the close button: asks when something was typed. */
  protected async requestClose(): Promise<void> {
    if (this.state.saving()) {
      this.shown.set(true);
      return;
    }
    if (!this.dirty()) return this.close();
    const accepted = await confirmDiscard(this.translate, this.injector);
    if (accepted) this.close();
    else this.shown.set(true);
  }

  /** Cancel: closes without saving and without a question. */
  protected close(): void {
    this.state.closeNewTeam();
    this.shown.set(false);
    this.returnFocus();
  }

  /** Creates the team; the pane shows it when it is stored. */
  protected submit(): void {
    if (!this.canCreate()) return;
    void this.state
      .createHierarchy({
        name: this.name().trim(),
        description: this.description().trim() || undefined,
        rootAgentId: this.rootAgentId(),
        maxDepth: this.numberOf(this.maxDepth(), 3),
        maxNodes: this.numberOf(this.maxNodes(), 32),
      })
      .then((created) => {
        if (created) this.returnFocus();
      });
  }

  /** Puts the focus back on the New team button that opened the window. */
  private returnFocus(): void {
    const label = this.translate.instant("agents.tree.action.new").toLowerCase();
    setTimeout(() => {
      const page: ParentNode = document;
      const target = [...page.querySelectorAll<HTMLButtonElement>("button")].find(
        (button) => button.textContent?.trim().toLowerCase() === label
      );
      target?.focus();
    });
  }
}
