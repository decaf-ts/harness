/**
 * @module harness-prompt-studio/ui/components/row
 * @description One row of the Prompt Studio side menu.
 * @summary Shows the name and the count of a prompt or a dataset; the name opens it, the
 * icon-only button asks the side menu for its menu of actions.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  model,
  output,
} from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfTooltipDirective,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { promptStudioLanguage } from "../../helpers/language";
import { harnessPromptStudioRowTheme, type IHarnessPromptStudioRowTheme, type IPromptStudioSideRow } from "./theme";

/**
 * @description Side-menu row (`ngx-decaf-harness-prompt-studio-row`)
 * @class DcfHarnessPromptStudioRowComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-row",
  standalone: true,
  imports: [CommonModule, DcfBadgeComponent, DcfButtonComponent, DcfIconComponent, DcfTooltipDirective, DcfTranslatePipe],
  templateUrl: "./row.component.html",
  styleUrl: "./row.component.scss",
  host: { class: "block w-full min-w-0" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioRowComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioRowTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioRowTheme>(() =>
    mergeTheme<IHarnessPromptStudioRowTheme>(harnessPromptStudioRowTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-row-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Row record given by the list renderer. */
  readonly item = input<IPromptStudioSideRow | undefined>(undefined);
  /** Raw record given by the list renderer. */
  readonly model = input<IPromptStudioSideRow | undefined>(undefined);

  /** Emitted when the name is used: open the row. */
  readonly openEvent = output<{ id: string; kind: "prompt" | "dataset" }>();
  /** Emitted when the menu button is used, with the element the menu anchors to. */
  readonly menuEvent = output<{
    id: string;
    kind: "prompt" | "dataset";
    title: string;
    anchor: HTMLElement | null;
  }>();

  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = promptStudioLanguage(this.translate, this.destroyRef);

  /** The row shown. */
  protected readonly row = computed<IPromptStudioSideRow | null>(() => this.item() ?? this.model() ?? null);

  /** Translated count label of the row, following the active language. */
  protected countText(): string {
    this.language();
    const row = this.row();
    if (!row) return "";
    return this.translate.instant(`harness.promptStudio.${row.countKey}`, { count: row.count });
  }

  /** Opens the row. */
  protected handleOpen(): void {
    const row = this.row();
    if (row) this.openEvent.emit({ id: row.id, kind: row.kind });
  }

  /** Asks for the menu of the row, anchored to the button pressed. */
  protected handleMenu(event: Event): void {
    const row = this.row();
    if (!row) return;
    const source = event as Event & { currentTarget?: EventTarget | null };
    const anchor = (source.currentTarget ?? source.target) as HTMLElement | null;
    this.menuEvent.emit({ id: row.id, kind: row.kind, title: row.name, anchor });
  }
}
