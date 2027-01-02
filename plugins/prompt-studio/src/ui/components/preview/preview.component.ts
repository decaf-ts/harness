/**
 * @module harness-prompt-studio/ui/components/preview
 * @description Preview dialog of Prompt Studio: the SHA-256 hash and the composed system and
 * user text, each with a copy control.
 * @summary Composes with the shared `composePrompt`, the same function Generate uses on the
 * server, so both report the same composed text and hash for the same prompt. The hash is the
 * SHA-256 of the JSON of `sent`.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessChatCodeBlockComponent, DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import type {
  PromptStudioDatasetView,
  PromptStudioPromptView,
} from "../../../shared/contracts";
import {
  composePrompt,
  type PromptStudioDatasetData,
  type PromptStudioVersionLike,
} from "../../../shared/compose";
import { DcfHarnessPromptStudioExportPromptComponent } from "../export-prompt/export-prompt.component";
import { DcfHarnessPromptStudioFingerprintComponent } from "../fingerprint/fingerprint.component";
import { harnessPromptStudioPreviewTheme, type IHarnessPromptStudioPreviewTheme } from "./theme";

/**
 * @description Preview dialog (`ngx-decaf-harness-prompt-studio-preview`)
 * @class DcfHarnessPromptStudioPreviewComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-preview",
  standalone: true,
  imports: [
    CommonModule,
    DcfButtonComponent,
    DcfHarnessChatCodeBlockComponent,
    DcfHarnessModalComponent,
    DcfHarnessPromptStudioExportPromptComponent,
    DcfHarnessPromptStudioFingerprintComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./preview.component.html",
  styleUrl: "./preview.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioPreviewComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioPreviewTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioPreviewTheme>(() =>
    mergeTheme<IHarnessPromptStudioPreviewTheme>(harnessPromptStudioPreviewTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-preview-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Whether the dialog is open. */
  readonly open = model(false);
  /** The prompt shown: messages and variables of the draft. */
  readonly prompt = input<PromptStudioPromptView | null>(null);
  /** Draft texts by variant id. */
  readonly texts = input<Record<string, string>>({});
  /** Project variables of the prompt's project. */
  readonly projectVariables = input<Record<string, string>>({});
  /** Datasets of the data blocks, with their items and affix. */
  readonly datasets = input<readonly PromptStudioDatasetView[]>([]);
  /** Latest item texts by item id, for data blocks. */
  readonly dataTexts = input<Record<string, string>>({});

  /** Emitted when a composed text or the hash was copied. */
  readonly copyEvent = output<string>();

  /** Whether the export prompt dialog is open. */
  protected readonly exportOpen = signal(false);

  /** Composed prompt of the draft, or `null` while no prompt is shown. */
  readonly composed = computed(() => {
    const prompt = this.prompt();
    if (!prompt) return null;
    const versions = new Map<string, PromptStudioVersionLike>();
    for (const [id, body] of Object.entries(this.texts() ?? {})) {
      versions.set(id, { id, number: prompt.versions?.[id] ?? 1, body });
    }
    const itemNames = new Map<string, string>();
    for (const dataset of this.datasets()) {
      for (const item of dataset.items ?? []) {
        if (item.name !== undefined) itemNames.set(item.id, item.name);
        versions.set(item.id, {
          id: item.id,
          number: item.version,
          body: this.dataTexts()[item.id] ?? item.text ?? "",
        });
      }
    }
    const datasetData = new Map<string, PromptStudioDatasetData>(
      this.datasets().map((dataset) => [
        dataset.id,
        {
          prefix: dataset.prefix ?? "",
          suffix: dataset.suffix ?? "",
          itemIds: [...(dataset.items ?? [])]
            .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
            .map((item) => item.id),
        },
      ])
    );
    return composePrompt(
      { messages: prompt.messages ?? [], variables: prompt.variables ?? {} },
      versions,
      this.projectVariables(),
      itemNames,
      datasetData
    );
  });

  /** SHA-256 hash of the composed `sent` JSON. */
  readonly hash = computed(() => this.composed()?.hash ?? "");

  /** Composed system text. */
  readonly systemText = computed(
    () => this.composed()?.sent.find((message) => message.role === "system")?.text ?? ""
  );

  /** Composed user text. */
  readonly userText = computed(
    () => this.composed()?.sent.find((message) => message.role === "user")?.text ?? ""
  );

  /** Opens the export prompt dialog for the prompt shown, closing Preview first. */
  protected openExport(): void {
    this.open.set(false);
    this.exportOpen.set(true);
  }

  /** Copies a text and reports it. */
  protected copy(what: "hash" | "system" | "user"): void {
    const value =
      what === "hash" ? this.hash() : what === "system" ? this.systemText() : this.userText();
    try {
      void navigator.clipboard?.writeText(value).catch(() => undefined);
    } catch {
      // A browser without the clipboard API keeps the text on screen.
    }
    this.copyEvent.emit(what);
  }
}
