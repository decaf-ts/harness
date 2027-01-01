/**
 * @module harness-prompt-studio/ui/components/affix-templates
 * @description Affixation templates of a dataset: inline pairs and block markers that fill the
 * prefix and suffix of the dataset.
 * @summary Pressing a template emits its prefix and suffix; the owner stores them on the
 * dataset. Inline templates wrap the item on the same line (`[` `]`, `[[` `]]`, `{` `}`, `{{` `}}`,
 * `'` `'`, `'''` `'''`, `"` `"`, `"""` `"""`); block templates put `---`, `===`, `***` or `"""`
 * each on its own line around the item.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  PROMPT_STUDIO_BLOCK_AFFIXES,
  PROMPT_STUDIO_INLINE_AFFIXES,
  harnessPromptStudioAffixTemplatesTheme,
  type IPromptStudioAffixTemplate,
  type IHarnessPromptStudioAffixTemplatesTheme,
} from "./theme";

/** Kind of affixation template, or the input that picks `inline` or `block`. */
export type PromptStudioAffixKind = "inline" | "block";

/**
 * @description Affixation templates (`ngx-decaf-harness-prompt-studio-affix-templates`)
 * @class DcfHarnessPromptStudioAffixTemplatesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-affix-templates",
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./affix-templates.component.html",
  styleUrl: "./affix-templates.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioAffixTemplatesComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioAffixTemplatesTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioAffixTemplatesTheme>(() =>
    mergeTheme<IHarnessPromptStudioAffixTemplatesTheme>(
      harnessPromptStudioAffixTemplatesTheme,
      this.theme()
    )
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-affix-templates-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Which templates are drawn: inline pairs or block markers. */
  readonly kind = input<PromptStudioAffixKind>("inline");
  /** Whether the buttons are disabled. */
  readonly disabled = input(false);

  /** Emitted with the prefix and suffix the chosen template fills. */
  readonly pickEvent = output<{ prefix: string; suffix: string }>();

  /** Templates drawn for the chosen kind. */
  protected readonly templates = computed<readonly IPromptStudioAffixTemplate[]>(() =>
    this.kind() === "block" ? PROMPT_STUDIO_BLOCK_AFFIXES : PROMPT_STUDIO_INLINE_AFFIXES
  );

  /** Emits the chosen template pair. */
  protected pick(template: IPromptStudioAffixTemplate): void {
    if (this.disabled()) return;
    this.pickEvent.emit({ prefix: template.prefix, suffix: template.suffix });
  }
}
