/**
 * @module harness-agents/ui/components/versions
 * @description The window "Versions": the published versions of an agent, what changed from one to the draft, and Restore.
 * @summary Newest first, with number and date without seconds; the one in use is marked as text.
 * The chosen version is compared with the draft on screen in the inline text diff of the core, in
 * two columns that scroll alone. Restore copies that content onto the draft and is off when the
 * version equals what is on the screen: the version in use stays until Publish. A refused Restore
 * shows its reason over the list and keeps the list and the difference on screen. Close leaves
 * without a question.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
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
import { DcfButtonComponent, DcfSpinnerComponent, DcfTranslatePipe, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessGitArtifactDiffComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import type { AgentProfileVersionView } from "@decaf-ts/harness/shared";
import { TranslateService } from "@ngx-translate/core";
import { reasonOf } from "../../helpers/values";
import { profileText, type VersionLabel } from "../../helpers/versions";
import { DcfHarnessAgentsService } from "../../services/agents.service";
import { harnessAgentsVersionsTheme, type IHarnessAgentsVersionsTheme } from "./theme";

/**
 * @description Versions window (`ngx-decaf-harness-agents-versions`)
 * @class DcfHarnessAgentsVersionsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-agents-versions",
  standalone: true,
  imports: [DcfButtonComponent, DcfHarnessGitArtifactDiffComponent, DcfHarnessModalComponent, DcfSpinnerComponent, DcfTranslatePipe],
  templateUrl: "./versions.component.html",
  styleUrl: "./versions.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessAgentsVersionsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessAgentsVersionsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessAgentsVersionsTheme>(() => ({
    ...harnessAgentsVersionsTheme,
    ...(this.theme() ?? {}),
  }));
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-agents-versions-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the window is open (the owner gives it). */
  readonly open = input(false);
  /** The window closed. */
  readonly closed = output<void>();

  protected readonly state = inject(DcfHarnessAgentsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  protected readonly shown = linkedSignal(() => this.open());
  protected readonly versions = signal<readonly AgentProfileVersionView[]>([]);
  protected readonly loading = signal(false);
  protected readonly error = signal("");
  protected readonly restoreError = signal("");
  protected readonly selected = signal<number | null>(null);
  protected readonly restoring = signal(false);
  private loadSeq = 0;

  /** The version chosen for the difference. */
  protected readonly chosen = computed<AgentProfileVersionView | undefined>(() =>
    this.versions().find((version) => version.revision === this.selected())
  );
  /** Text of the chosen version. */
  protected readonly previous = computed(() =>
    this.chosen() ? profileText(this.chosen()!.snapshot, this.label) : ""
  );
  /** Text of the draft on screen. */
  protected readonly current = computed(() => {
    const agent = this.state.current();
    return agent ? profileText(agent, this.label) : "";
  });
  /** Revision in use: the published one, until another is published. */
  protected readonly inUse = computed(() => this.state.current()?.publishedRevision ?? 0);

  private readonly label: VersionLabel = (key, params) => this.translate.instant(key, params);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      this.shown.set(true);
      untracked(() => {
        this.restoring.set(false);
        void this.load();
      });
    });
  }

  protected async load(): Promise<void> {
    const agent = this.state.current();
    if (!agent) return;
    const turn = ++this.loadSeq;
    this.loading.set(true);
    this.error.set("");
    this.restoreError.set("");
    this.versions.set([]);
    this.selected.set(null);
    try {
      const versions = await this.state.versions(agent.id);
      if (turn !== this.loadSeq || this.state.current()?.id !== agent.id) return;
      this.versions.set(versions);
      const use = agent.publishedRevision;
      this.selected.set(versions.find((version) => version.revision === use)?.revision ?? versions[0]?.revision ?? null);
      setTimeout(() =>
        this.host?.nativeElement.querySelector<HTMLElement>('[data-testid^="agents-version-"] button')?.focus()
      );
    } catch (failure: unknown) {
      if (turn !== this.loadSeq || this.state.current()?.id !== agent.id) return;
      this.error.set(reasonOf(failure, this.translate));
    } finally {
      if (turn === this.loadSeq) this.loading.set(false);
    }
  }

  /** Whether Restore is off: nothing chosen, a Restore on its way, or the version equals the screen. */
  protected readonly restoreDisabled = computed(
    () => this.selected() === null || this.restoring() || this.previous() === this.current()
  );
  /** Version the Restore button names. */
  protected readonly restoreRevision = computed(() => this.selected() ?? this.inUse());

  /** Date of a version, in the language of the page, without seconds. */
  protected dateOf(version: AgentProfileVersionView): string {
    return new Date(version.createdAt).toLocaleString(this.translate.getCurrentLang() || undefined, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  /** Chooses the version shown in the difference. */
  protected select(revision: number): void {
    this.selected.set(revision);
    this.restoreError.set("");
  }

  /** Copies the chosen version onto the draft. */
  protected async restore(): Promise<void> {
    const agent = this.state.current();
    const revision = this.selected();
    if (!agent || revision === null || this.restoring()) return;
    this.restoring.set(true);
    this.restoreError.set("");
    const restored = await this.state.restore(agent.id, revision);
    this.restoring.set(false);
    if (restored || this.state.approvalPrompt()) {
      // A wide version waits for the approval secret: the window leaves so the question is seen.
      this.close();
      return;
    }
    // A refusal of Restore keeps the list and the difference on screen.
    this.restoreError.set(this.state.actionErrorOf(agent.id));
  }

  /** Close: leaves without a question. */
  protected close(): void {
    this.shown.set(false);
    this.closed.emit();
  }
}
