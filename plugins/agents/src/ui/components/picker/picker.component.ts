/**
 * @module harness-agents/ui/components/picker
 * @description The window that chooses the tools or the skills of an agent.
 * @summary One line with two equal columns: the way of the tools list (always drawn) and the search;
 * skills put their hint in the place of the way. Rows carry the name, a description of two lines at
 * most and the tick at the right edge, in a box of fixed height. `Every tool` keeps the way on
 * screen, hides only the search, the list and the count, and says what it means, keeping the ticks
 * in memory while the window is open. Save stores the way and the list in one PATCH; Escape, the
 * mask and the close button ask when something changed; Cancel does not.
 */
import { SlicePipe } from "@angular/common";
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
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfSelectComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
} from "@decaf-ts/harness-core/ui";
import type { IHarnessSettingsItemTheme, IHarnessSettingsRowsTheme } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import type { AgentToolsMode } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { confirmDiscard } from "../../helpers/confirm";
import { textOf } from "../../helpers/values";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { harnessAgentsPickerTheme, type IHarnessAgentsPickerTheme } from "./theme";

/** Which list the window picks from. */
export type PickerMode = "tools" | "skills";

/** One row of the list. */
interface PickerRow {
  readonly name: string;
  readonly description: string;
  readonly missing: boolean;
}

/**
 * @description Tools and skills window (`ngx-decaf-harness-agents-picker`)
 * @class DcfHarnessAgentsPickerComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-picker",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfInputFieldComponent,
    DcfSelectComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    SlicePipe,
  ],
  templateUrl: "./picker.component.html",
  styleUrl: "./picker.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsPickerComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsPickerTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsPickerTheme>(() => ({
    ...harnessAgentsPickerTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-picker-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open (the owner gives it). */
  readonly open = input(false);
  /** Tools or skills. */
  readonly mode = input<PickerMode>("tools");
  /** The window closed: saved, cancelled or discarded. */
  readonly closed = output<void>();

  protected readonly state = inject(DcfHarnessAgentsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);

  protected readonly shown = linkedSignal(() => this.open());
  protected readonly textOf = textOf;
  protected readonly search = signal("");
  protected readonly ticked = signal<ReadonlySet<string>>(new Set());
  protected readonly toolsMode = signal<AgentToolsMode>("all");
  protected readonly saving = signal(false);

  /** Theme of one row: no side inset, a line below, the tick at the right edge. */
  protected readonly rowTheme = computed<Partial<IHarnessSettingsItemTheme>>(() => ({
    root: this.resolvedTheme().row,
    control: this.resolvedTheme().rowControl,
    helper: this.resolvedTheme().rowHelper,
  }));
  /** Theme of the fixed list box. */
  protected readonly rowsTheme = computed<Partial<IHarnessSettingsRowsTheme>>(() => ({
    scroller: this.resolvedTheme().scroller,
  }));
  /** Translation key of the search field. */
  protected readonly searchKey = computed(() =>
    this.mode() === "skills" ? "agents.picker.searchSkills" : "agents.picker.searchTools"
  );
  /** Tools in the `Every tool` way: nothing to tick, no search and no list. */
  protected readonly allTools = computed(() => this.mode() === "tools" && this.toolsMode() === "all");

  /** Options of the way of the tools list. */
  protected readonly modeOptions = computed(() => [
    { value: "all", text: this.translate.instant("agents.tools.all") },
    { value: "except", text: this.translate.instant("agents.tools.except") },
    { value: "only", text: this.translate.instant("agents.tools.only") },
  ]);

  /** Whether the catalogue is still being read. */
  protected readonly loading = computed(() =>
    this.mode() === "tools" ? this.state.tools() === null : this.state.skills() === null
  );

  /** The rows on screen: the catalogue, then the stored names that no longer exist, filtered by the search. */
  protected readonly visible = computed<readonly PickerRow[]>(() => {
    const catalogue: PickerRow[] =
      this.mode() === "tools"
        ? (this.state.tools() ?? []).map((tool) => ({ name: tool.name, description: tool.description, missing: false }))
        : (this.state.skills() ?? []).map((skill) => ({ name: skill.name, description: skill.description, missing: false }));
    const known = new Set(catalogue.map((row) => row.name));
    const missing: PickerRow[] = [...this.ticked()]
      .filter((name) => !known.has(name))
      .map((name) => ({ name, description: this.translate.instant("agents.picker.missingDescription"), missing: true }));
    const query = this.search().trim().toLowerCase();
    return [...catalogue, ...missing].filter(
      (row) => !query || `${row.name}\n${row.description}`.toLowerCase().includes(query)
    );
  });

  /** Whether what the window holds differs from what the agent has. */
  protected readonly dirty = computed(() => {
    const agent = this.state.current();
    if (!agent) return false;
    if (this.mode() === "tools") return this.toolsMode() !== (agent.toolsMode ?? "all") || !sameNames(this.ticked(), agent.tools ?? []);
    return !sameNames(this.ticked(), agent.skills ?? []);
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const mode = this.mode();
      untracked(() => {
        const agent = this.state.current();
        this.search.set("");
        this.saving.set(false);
        this.toolsMode.set((agent?.toolsMode ?? "all") as AgentToolsMode);
        this.ticked.set(new Set(mode === "tools" ? (agent?.tools ?? []) : (agent?.skills ?? [])));
        this.shown.set(true);
      });
      setTimeout(() => {
        const root = this.host?.nativeElement;
        const target =
          mode === "tools"
            ? root?.querySelector<HTMLElement>('[data-testid="agents-picker-mode"] [role="combobox"]')
            : root?.querySelector<HTMLElement>('[data-testid="agents-picker-search"] input');
        target?.focus();
      });
      if (mode === "tools") void this.state.loadTools();
      else void this.state.loadSkills();
    });
  }

  /** Chooses the way of the tools list. */
  protected setMode(event: unknown): void {
    const value = textOf(event);
    if (value === "all" || value === "except" || value === "only") this.toolsMode.set(value);
  }

  /** Whether a name is ticked. */
  protected isTicked(name: string): boolean {
    return this.ticked().has(name);
  }

  /** Ticks or unticks one row. */
  protected toggle(name: string, event: unknown): void {
    const next = new Set(this.ticked());
    if (textOf(event) === "true") next.add(name);
    else next.delete(name);
    this.ticked.set(next);
  }

  /** Saves the way (tools) and the list in one PATCH. */
  protected async save(): Promise<void> {
    const agent = this.state.current();
    if (!agent || this.saving()) return;
    this.saving.set(true);
    const names = [...this.ticked()];
    await this.state.save(agent.id, this.mode() === "tools" ? { toolsMode: this.toolsMode(), tools: names } : { skills: names });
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

/** Whether two lists of names hold the same names, in any order. */
function sameNames(left: ReadonlySet<string>, right: readonly string[]): boolean {
  if (left.size !== new Set(right).size) return false;
  return right.every((name) => left.has(name));
}
