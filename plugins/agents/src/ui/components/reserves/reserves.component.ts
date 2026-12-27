/**
 * @module harness-agents/ui/components/reserves
 * @description The window "If the model fails": the two reserves of an agent, in the order they are tried.
 * @summary Two `route` pairs: the first reserve is the cheaper model, the second the fallback. Save
 * stores the four fields in one PATCH; a reserve equal to the main model or to the other is refused
 * in that reserve. Cancel closes without saving; Escape, the mask and the close button ask when
 * something changed.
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
  output,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import { confirmDiscard } from "../../helpers/confirm";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { DcfHarnessAgentsRouteComponent, type AgentPair } from "../route/route.component";
import { harnessAgentsReservesTheme, type IHarnessAgentsReservesTheme } from "./theme";

/**
 * @description Reserves window (`ngx-decaf-harness-agents-reserves`)
 * @class DcfHarnessAgentsReservesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-reserves",
  standalone: true,
  imports: [DcfButtonComponent, DcfHarnessAgentsRouteComponent, DcfHarnessModalComponent, DcfTranslatePipe],
  templateUrl: "./reserves.component.html",
  styleUrl: "./reserves.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsReservesComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsReservesTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsReservesTheme>(() => ({
    ...harnessAgentsReservesTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-reserves-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open (the owner gives it). */
  readonly open = input(false);
  /** The window closed: saved, cancelled or discarded. */
  readonly closed = output<void>();

  protected readonly state = inject(DcfHarnessAgentsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);

  /** The window on screen; the modal writes it false on a user close. */
  protected readonly shown = linkedSignal(() => this.open());

  protected readonly firstProvider = signal("");
  protected readonly firstModel = signal("");
  protected readonly secondProvider = signal("");
  protected readonly secondModel = signal("");
  protected readonly firstError = signal("");
  protected readonly secondError = signal("");
  protected readonly saving = signal(false);

  /** Whether what the window holds differs from what the agent has. */
  protected readonly dirty = computed(() => {
    const agent = this.state.current();
    if (!agent) return false;
    return (
      this.firstProvider() !== (agent.cheapProvider ?? "") ||
      this.firstModel() !== (agent.cheapModel ?? "") ||
      this.secondProvider() !== (agent.fallbackProvider ?? "") ||
      this.secondModel() !== (agent.fallbackModel ?? "")
    );
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const agent = this.state.current();
        this.firstProvider.set(agent?.cheapProvider ?? "");
        this.firstModel.set(agent?.cheapModel ?? "");
        this.secondProvider.set(agent?.fallbackProvider ?? "");
        this.secondModel.set(agent?.fallbackModel ?? "");
        this.firstError.set("");
        this.secondError.set("");
        this.saving.set(false);
        this.shown.set(true);
        setTimeout(() =>
          this.host?.nativeElement
            .querySelector<HTMLElement>('[data-testid="agents-cheap-provider"] [role="combobox"]')
            ?.focus()
        );
      });
    });
  }

  /** A whole pair chosen for the first reserve. */
  protected setFirst(pair: AgentPair): void {
    this.firstProvider.set(pair.provider);
    this.firstModel.set(pair.model);
    this.firstError.set("");
  }

  /** A whole pair chosen for the second reserve. */
  protected setSecond(pair: AgentPair): void {
    this.secondProvider.set(pair.provider);
    this.secondModel.set(pair.model);
    this.secondError.set("");
  }

  /** Saves the four fields in one PATCH, unless a reserve repeats another model. */
  protected async save(): Promise<void> {
    const agent = this.state.current();
    if (!agent || this.saving()) return;
    const first = { provider: this.firstProvider(), model: this.firstModel() };
    const second = { provider: this.secondProvider(), model: this.secondModel() };
    const main = { provider: agent.provider ?? "", model: agent.model ?? "" };
    const same = (left: AgentPair, right: AgentPair): boolean =>
      !!left.provider && !!left.model && left.provider === right.provider && left.model === right.model;
    const firstError = same(first, main)
      ? "agents.reserves.main"
      : same(first, second)
        ? "agents.reserves.duplicate"
        : "";
    const secondError = same(second, main)
      ? "agents.reserves.main"
      : same(second, first)
        ? "agents.reserves.duplicate"
        : "";
    this.firstError.set(firstError ? this.translate.instant(firstError) : "");
    this.secondError.set(secondError ? this.translate.instant(secondError) : "");
    if (firstError || secondError) return;
    this.saving.set(true);
    await this.state.save(agent.id, {
      cheapProvider: first.provider,
      cheapModel: first.model,
      fallbackProvider: second.provider,
      fallbackModel: second.model,
    });
    this.saving.set(false);
    this.close();
  }

  /** Cancel: closes without saving and without a question. */
  protected cancel(): void {
    this.close();
  }

  /** Escape, the mask or the close button: asks when something changed. */
  protected async requestClose(): Promise<void> {
    if (this.saving()) return;
    if (!this.dirty()) return this.close();
    const accepted = await confirmDiscard(this.translate, this.injector);
    if (accepted) this.close();
    else this.shown.set(true);
  }

  private close(): void {
    this.shown.set(false);
    this.closed.emit();
  }
}
