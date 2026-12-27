/**
 * @module harness-ui/projects/harness-workspace-picker/harness-workspace-picker.component
 * @description Reusable workspace picker of the harness project screens.
 * @summary Replaces the free-text workspace input with a searchable, validated
 * `ngx-decaf-select` backed by the registered workspace list. Renders through the external
 * template and the {@link harnessWorkspacePickerTheme} slots; the host palette follows
 * {@link NgxMediaService}.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  model,
  signal,
  untracked,
} from "@angular/core";
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from "@angular/forms";
import {
  AngularEngineKeys,
  DcfInputFieldComponent,
  DcfLabelComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import type { WorkspaceView } from "@decaf-ts/harness-core/ui/common";
import type { IHarnessWorkspacePickerTheme } from "./theme";
import { harnessWorkspacePickerTheme } from "./theme";

/**
 * @description Reusable workspace picker (`ngx-decaf-harness-workspace-picker`).
 * @summary Replaces the free-text workspace input with a searchable, validated
 * `ngx-decaf-select` backed by the registered workspace list. It is a
 * {@link ControlValueAccessor}, so a parent `ReactiveFormsModule` form can bind
 * it with `formControlName`. The empty option means "no workspace" (an
 * unassign); a stored id that is not in the list is shown as an explicit
 * unknown/invalid option instead of being silently dropped. Every visual class
 * comes from {@link harnessWorkspacePickerTheme}, and the host palette follows
 * {@link NgxMediaService}.
 *
 * Data-testids (`testIdPrefix()`, `-search`, `-select`, `-invalid`) are the
 * verification contract.
 * @class HarnessWorkspacePickerComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-picker",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfInputFieldComponent,
    DcfLabelComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => HarnessWorkspacePickerComponent),
      multi: true,
    },
  ],
  templateUrl: "./harness-workspace-picker.component.html",
  styleUrl: "./harness-workspace-picker.component.scss",
})
export class HarnessWorkspacePickerComponent
  implements IDecafComponent, ControlValueAccessor
{
  /** Theme slots of the workspace picker. */
  readonly theme: IHarnessWorkspacePickerTheme = harnessWorkspacePickerTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly mediaService = inject(NgxMediaService);

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workspace-picker-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Available registered workspaces to pick from. */
  readonly workspaces = input<WorkspaceView[]>([]);
  /**
   * Id applied to the inner select combobox and the base of the `<controlId>-search` and
   * `<controlId>-invalid` ids. The combobox is a `div role="combobox"` named by the select
   * `[placeholder]` (the workspace label), not by an external `<label for>`.
   */
  readonly controlId = input<string>("workspace-picker");
  /** Prefix for stable `data-testid` hooks. */
  readonly testIdPrefix = input<string>("workspace-picker");

  readonly value = signal<string | null>(null);
  readonly disabled = signal(false);
  readonly search = signal("");

  private onChange: (value: string) => void = () => undefined;
  onTouchedFn: () => void = () => undefined;

  /** Root theme classes joined with caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  /** Stable DOM id shared by the search label and the library search input's inner control. */
  readonly searchInputId = computed(() => `${this.controlId()}-search`);

  readonly options = computed<WorkspaceView[]>(() => {
    const all = this.workspaces();
    const term = this.search().trim().toLowerCase();
    const filtered = term
      ? all.filter((workspace) =>
          `${workspace.title} ${workspace.path} ${workspace.workspaceId}`
            .toLowerCase()
            .includes(term)
        )
      : all;
    const current = this.value();
    if (
      current &&
      !filtered.some((workspace) => workspace.workspaceId === current)
    ) {
      const existing = all.find(
        (workspace) => workspace.workspaceId === current
      );
      if (existing) {
        return [
          existing,
          ...filtered.filter((workspace) => workspace !== existing),
        ];
      }
    }
    if (
      current &&
      !filtered.some((workspace) => workspace.workspaceId === current)
    ) {
      return [
        {
          workspaceId: current,
          path: "",
          title: current,
          sessionIds: [],
          createdAt: "",
          updatedAt: "",
        },
        ...filtered,
      ];
    }
    return filtered;
  });

  /** Select options: the "none" entry followed by the filtered workspaces. */
  readonly selectOptions = computed<{ value: string; text: string }[]>(() => [
    { value: "", text: "harness.projects.workspace.none" },
    ...this.options().map((workspace) => ({
      value: workspace.workspaceId,
      text: workspace.path
        ? `${workspace.title} — ${workspace.path}`
        : workspace.title,
    })),
  ]);

  readonly isUnknown = computed(() => {
    const current = this.value();
    if (!current) return false;
    return !this.workspaces().some(
      (workspace) => workspace.workspaceId === current
    );
  });

  constructor() {
    effect(() => {
      const enabled = this.enableDarkMode();
      const isDark = enabled && this.mediaService.isDarkModeSignal();
      untracked(() =>
        this.mediaService.toggleClass(
          this.host,
          AngularEngineKeys.DARK_PALETTE_CLASS,
          isDark
        )
      );
    });
  }

  writeValue(value: string | null | undefined): void {
    this.value.set(value ? value : null);
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  /**
   * @description Update the search term from the library search input.
   * @param {string} value - Current search input value.
   * @returns {void}
   */
  onSearchValue(value: string): void {
    this.search.set(value ?? "");
  }

  /**
   * @description Apply a select choice and mark the control touched.
   * @param {string} value - Selected option value (empty string unassigns).
   * @returns {void}
   */
  onSelectValue(value: string): void {
    const next = value ?? "";
    this.value.set(next || null);
    this.onChange(next);
    this.onTouchedFn();
  }
}
