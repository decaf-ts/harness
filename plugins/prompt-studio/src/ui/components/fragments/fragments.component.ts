/**
 * @module harness-prompt-studio/ui/components/fragments
 * @description Frozen fragments trail of a completion: one step per fragment in message order.
 * @summary Each step shows its block name, its variant or item name and `(vN)` only above
 * version 1. Pointing at or focusing a step shows a popover with the message role and the frozen
 * resolved text, where each known variable value is marked with the colour of its scope. The
 * trail reads only the frozen fields of the completion, so a later edit or deletion of the
 * prompt, a block or a dataset item never changes it.
 */
import { CommonModule } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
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
import { TranslateService } from "@ngx-translate/core";
import type {
  PromptStudioFragment,
  PromptStudioVariableValue,
} from "../../../shared/contracts";
import {
  harnessPromptStudioFragmentsTheme,
  type IHarnessPromptStudioFragmentsTheme,
} from "./theme";

/** One run of the frozen text: plain text or a marked variable value. */
export interface IPromptStudioFragmentTextPart {
  readonly text: string;
  readonly variable?: { readonly name: string; readonly scope: "prompt" | "project" };
}

/**
 * Split frozen text into plain runs and variable values, longest value first. Empty values are
 * never marked.
 */
export function fragmentTextParts(
  text: string,
  variables: readonly PromptStudioVariableValue[]
): IPromptStudioFragmentTextPart[] {
  const values = (variables ?? [])
    .filter((variable) => typeof variable?.value === "string" && variable.value.length > 0)
    .sort((left, right) => right.value.length - left.value.length);
  const parts: IPromptStudioFragmentTextPart[] = [];
  let plain = "";
  let index = 0;
  while (index < text.length) {
    const match = values.find((variable) => text.startsWith(variable.value, index));
    if (match) {
      if (plain.length) {
        parts.push({ text: plain });
        plain = "";
      }
      parts.push({
        text: match.value,
        variable: { name: match.name, scope: match.scope },
      });
      index += match.value.length;
      continue;
    }
    plain += text[index];
    index += 1;
  }
  if (plain.length) parts.push({ text: plain });
  return parts;
}

/**
 * @description Frozen fragments trail (`ngx-decaf-harness-prompt-studio-fragments`)
 * @class DcfHarnessPromptStudioFragmentsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-prompt-studio-fragments",
  standalone: true,
  imports: [CommonModule, DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./fragments.component.html",
  styleUrl: "./fragments.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessPromptStudioFragmentsComponent implements IDecafComponent {
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessPromptStudioFragmentsTheme>>();
  protected readonly resolvedTheme = computed<IHarnessPromptStudioFragmentsTheme>(() =>
    mergeTheme<IHarnessPromptStudioFragmentsTheme>(harnessPromptStudioFragmentsTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-prompt-studio-fragments-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  /** Frozen fragments of the completion, in message order. */
  readonly fragments = input<readonly PromptStudioFragment[]>([]);
  /** Variable values frozen on the completion, used to mark the resolved text. */
  readonly variables = input<readonly PromptStudioVariableValue[]>([]);

  private readonly translate = inject(TranslateService);
  /** Index of the fragment whose popover is shown. */
  protected readonly activeIndex = signal<number | null>(null);

  /** Fragment whose popover is open, when any. */
  protected readonly activeFragment = computed<PromptStudioFragment | null>(() => {
    const index = this.activeIndex();
    if (index === null) return null;
    return this.fragments()[index] ?? null;
  });

  /** Parts of the active fragment's frozen resolved text. */
  protected readonly activeParts = computed<IPromptStudioFragmentTextPart[]>(() => {
    const fragment = this.activeFragment();
    return fragment ? fragmentTextParts(fragment.text ?? "", this.variables()) : [];
  });

  /** Block name of a fragment, or its short unnamed fallback. */
  protected blockName(fragment: PromptStudioFragment): string {
    if (fragment.blockName && fragment.blockName.length) return fragment.blockName;
    return this.translate.instant("harness.promptStudio.fragments.unnamedBlock", {
      id: (fragment.blockId ?? "").slice(0, 6),
    });
  }

  /** Variant or item name of a fragment, or its unnamed fallback. */
  protected variantName(fragment: PromptStudioFragment): string {
    if (fragment.refName && fragment.refName.length) return fragment.refName;
    return this.translate.instant("harness.promptStudio.fragments.unnamedVariant");
  }

  /** Translation key of a fragment's message role. */
  protected roleKey(fragment: PromptStudioFragment): string {
    return fragment.role === "system"
      ? "harness.promptStudio.fragments.system"
      : "harness.promptStudio.fragments.user";
  }

  /** CSS class of a marked variable part. */
  protected variableClass(part: IPromptStudioFragmentTextPart): string {
    const theme = this.resolvedTheme();
    return part.variable?.scope === "project" ? theme.variableProject : theme.variablePrompt;
  }

  /** Shows the popover of a fragment. */
  protected show(index: number): void {
    this.activeIndex.set(index);
  }

  /** Hides the popover of a fragment when it is the open one. */
  protected hide(index: number): void {
    if (this.activeIndex() === index) this.activeIndex.set(null);
  }
}
