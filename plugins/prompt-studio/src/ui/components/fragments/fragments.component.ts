/**
 * @module harness-prompt-studio/ui/components/fragments
 * @description Frozen fragments trail of a completion: one step per fragment in message order.
 * @summary Each step shows its block name, its variant or item name and `(vN)` only above
 * version 1; unnamed blocks and variants carry the default names frozen at composition time
 * (`Block#` short id, `Variant N`, `Item N`). Pointing at or focusing a step shows a popover with
 * the message role and the frozen resolved text, where each variable value is marked at the
 * position the template composed it, using the frozen `template` of the fragment. The trail reads
 * only the frozen fields of the completion, so a later edit or deletion of the prompt, a block or
 * a dataset item never changes it.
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
import { shortBlockId } from "../../../shared/compose";
import { substituteTemplateParts } from "../../../shared/template";
import {
  harnessPromptStudioFragmentsTheme,
  type IHarnessPromptStudioFragmentsTheme,
} from "./theme";

/** One run of the frozen text: plain text or a marked variable value. */
export interface IPromptStudioFragmentTextPart {
  readonly text: string;
  readonly variable?: { readonly name: string; readonly scope: "prompt" | "project" };
}

/** Variable values as an own-property record, prompt value winning over project. */
function variableValues(variables: readonly PromptStudioVariableValue[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const variable of variables ?? []) {
    if (typeof variable?.name !== "string" || typeof variable?.value !== "string") continue;
    if (Object.prototype.hasOwnProperty.call(values, variable.name) && variable.scope === "project") {
      continue;
    }
    Object.defineProperty(values, variable.name, {
      value: variable.value,
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return values;
}

/** Counts non-overlapping occurrences of a value in a text. */
function occurrencesOf(text: string, value: string): number {
  if (!value.length) return 0;
  let count = 0;
  let index = 0;
  while (index <= text.length - value.length) {
    if (text.startsWith(value, index)) {
      count += 1;
      index += value.length;
      continue;
    }
    index += 1;
  }
  return count;
}

/**
 * Split frozen text into plain runs and variable values.
 * @summary With the fragment `template`, runs come from the composed positions of the template
 * (`substituteTemplateParts`), so only the characters a variable actually inserted are marked.
 * Without a template (an older completion or a data item, which is never scanned), a value is
 * marked only when it occurs exactly once in the text; an ambiguous value is left unmarked.
 * Empty values are never marked.
 * @param {string} text - the frozen resolved text.
 * @param {readonly PromptStudioVariableValue[]} variables - frozen variable values.
 * @param {string} [template] - raw template of the text block fragment, when frozen.
 * @return {IPromptStudioFragmentTextPart[]} plain and marked runs.
 * @function fragmentTextParts
 */
export function fragmentTextParts(
  text: string,
  variables: readonly PromptStudioVariableValue[],
  template?: string
): IPromptStudioFragmentTextPart[] {
  const byName = new Map<string, PromptStudioVariableValue>();
  for (const variable of variables ?? []) {
    if (typeof variable?.name !== "string") continue;
    if (!byName.has(variable.name) || variable.scope === "prompt") byName.set(variable.name, variable);
  }
  if (template !== undefined) {
    const values = variableValues(variables);
    return substituteTemplateParts(template, values).map((part) => {
      const variable = part.variable ? byName.get(part.variable) : undefined;
      return variable
        ? { text: part.text, variable: { name: variable.name, scope: variable.scope } }
        : { text: part.text };
    });
  }
  const source = text ?? "";
  const values = (variables ?? [])
    .filter(
      (variable) =>
        typeof variable?.value === "string" &&
        variable.value.length > 0 &&
        occurrencesOf(source, variable.value) === 1
    )
    .sort((left, right) => right.value.length - left.value.length);
  const parts: IPromptStudioFragmentTextPart[] = [];
  let plain = "";
  let index = 0;
  while (index < source.length) {
    const match = values.find((variable) => source.startsWith(variable.value, index));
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
    plain += source[index];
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
    return fragment
      ? fragmentTextParts(fragment.text ?? "", this.variables(), fragment.template)
      : [];
  });

  /** Block name of a fragment, or its short unnamed fallback. */
  protected blockName(fragment: PromptStudioFragment): string {
    if (fragment.blockName && fragment.blockName.length) return fragment.blockName;
    return this.translate.instant("harness.promptStudio.fragments.unnamedBlock", {
      id: shortBlockId(fragment.blockId ?? ""),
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
