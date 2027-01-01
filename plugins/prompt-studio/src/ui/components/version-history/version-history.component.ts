/**
 * @module harness-prompt-studio/ui/components/version-history
 * @description Version history dialog of a variant: every version newest first, the head marked
 * "current", each with a copy control and the text difference to the previous version.
 * @summary Reads `GET /prompt-studio/variants/:id/versions` each time it opens; a late answer of
 * an earlier opening is dropped. The first version shows no difference.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  DcfTooltipDirective,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DcfHarnessGitArtifactDiffComponent,
  DcfHarnessModalComponent,
} from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type { PromptStudioVariantVersion } from "../../../shared/contracts";
import { promptStudioErrorMessage } from "../../helpers/error";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import {
  harnessPromptStudioVersionHistoryTheme,
  type IHarnessPromptStudioVersionHistoryTheme,
} from "./theme";

/**
 * @description Version history dialog (`ngx-decaf-harness-prompt-studio-version-history`)
 * @class DcfHarnessPromptStudioVersionHistoryComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-version-history",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessGitArtifactDiffComponent,
    DcfHarnessModalComponent,
    DcfIconComponent,
    DcfTooltipDirective,
    DcfTranslatePipe,
  ],
  templateUrl: "./version-history.component.html",
  styleUrl: "./version-history.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioVersionHistoryComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioVersionHistoryTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioVersionHistoryTheme>(() =>
    mergeTheme<IHarnessPromptStudioVersionHistoryTheme>(
      harnessPromptStudioVersionHistoryTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-version-history-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** Variant whose versions are shown. */
  readonly variantId = input("");
  /** Optional variant name for the dialog title. */
  readonly variantName = input("");

  private readonly transport = inject(PROMPT_STUDIO_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);

  /** Every version, newest first. */
  protected readonly versions = signal<PromptStudioVariantVersion[]>([]);
  /** Whether the versions are loading. */
  protected readonly loading = signal(false);
  /** Load error text. */
  protected readonly error = signal<string | null>(null);
  private loadToken = 0;
  private destroyed = false;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });
    effect(() => {
      const open = this.open();
      const id = this.variantId();
      untracked(() => {
        if (!open || !id) {
          this.loadToken += 1;
          return;
        }
        void this.load(id);
      });
    });
  }

  /** Loads the versions of a variant; a late answer of an earlier load is dropped. */
  private async load(id: string): Promise<void> {
    const token = ++this.loadToken;
    this.loading.set(true);
    this.error.set(null);
    try {
      const loaded = await this.transport.getVariantVersions(id);
      if (this.destroyed || token !== this.loadToken) return;
      this.versions.set(
        [...(Array.isArray(loaded) ? loaded : [])].sort(
          (left, right) => right.number - left.number || left.id.localeCompare(right.id)
        )
      );
    } catch (failure) {
      if (this.destroyed || token !== this.loadToken) return;
      this.versions.set([]);
      this.error.set(
        promptStudioErrorMessage(
          failure,
          this.translate.instant("harness.promptStudio.versionHistory.loadError")
        )
      );
    } finally {
      if (!this.destroyed && token === this.loadToken) this.loading.set(false);
    }
  }

  /** Whether a version is the head (highest number). */
  protected isCurrent(version: PromptStudioVariantVersion): boolean {
    return this.versions().length > 0 && this.versions()[0].id === version.id;
  }

  /** The version right before the given one, when one exists. */
  protected previousOf(version: PromptStudioVariantVersion): PromptStudioVariantVersion | null {
    const older = this.versions().filter((entry) => entry.number < version.number);
    return older.length ? older[0] : null;
  }

  /** Copies a version's text on the clipboard. */
  protected copy(version: PromptStudioVariantVersion): void {
    try {
      void navigator.clipboard?.writeText(version.body ?? "").catch(() => undefined);
    } catch {
      // A browser without the clipboard API still leaves the text on screen.
    }
  }
}
