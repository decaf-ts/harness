/**
 * @module harness-providers/ui/components/pane
 * @description Header and save notice of the selected provider.
 * @summary The right position of the providers section holds the form of the model; this component
 * gives what no model does around it. `part="header"`: name (renamed in place), switch, connection
 * test, the menu with Rename and Delete and the confirmation of a removal. `part="key"`: under the
 * form, that a key is stored, since the server never gives it back. `part="status"`: the save
 * notice, the failed save with its retry and the failure of an action.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfDropdownComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, HarnessInnerAriaDirective } from "@harness/ui";
import { followTheme } from "../../helpers/theme";
import { textOf } from "../../helpers/values";
import { DRAFT_PROVIDER, DcfHarnessProvidersService } from "../../services/providers.service";
import { harnessProvidersPaneTheme, type IHarnessProvidersPaneTheme } from "./theme";

/**
 * @description Provider pane (`ngx-decaf-harness-providers-pane`)
 * @class DcfHarnessProvidersPaneComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-pane",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfDropdownComponent,
    DcfHarnessModalComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./pane.component.html",
  styleUrl: "./pane.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersPaneComponent implements IDecafComponent {
  /** Which part to draw. */
  readonly part = input<"header" | "key" | "status">("header");
  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessProvidersPaneTheme>>();
  protected readonly resolvedTheme = computed<IHarnessProvidersPaneTheme>(() =>
    mergeTheme<IHarnessProvidersPaneTheme>(harnessProvidersPaneTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-providers-pane-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);

  protected readonly state = inject(DcfHarnessProvidersService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly draftId = DRAFT_PROVIDER;
  protected readonly menuOpen = signal(false);
  /** The name being typed; `null` while the title is not an input. */
  protected readonly renaming = signal<string | null>(null);

  constructor() {
    followTheme(this.enableDarkMode);
  }

  protected toggle(event: unknown): void {
    const enabled = textOf(event) === "true";
    const provider = this.state.current();
    if (provider && enabled !== provider.enabled) this.state.patch({ enabled });
  }

  /** Closes the menu; the focus goes back to its button unless it went elsewhere. */
  protected closeMenu(): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    const active = this.host.nativeElement.ownerDocument.activeElement;
    if (!active || active === this.host.nativeElement.ownerDocument.body || this.host.nativeElement.contains(active))
      this.focus('[data-testid="provider-menu"] button');
  }

  protected startRename(): void {
    this.menuOpen.set(false);
    this.renaming.set(this.state.current()?.label ?? "");
    this.focus("[data-rename] input", true);
  }

  protected typeName(event: unknown): void {
    if (this.renaming() !== null) this.renaming.set(textOf(event));
  }

  /**
   * Takes the typed name; a blank one keeps the old name. From the keyboard, the focus goes back
   * to the menu that started it.
   */
  protected endRename(save: boolean, refocus = false): void {
    const typed = this.renaming()?.trim();
    if (this.renaming() === null) return;
    this.renaming.set(null);
    if (refocus) this.focus('[data-testid="provider-menu"] button');
    if (save && typed && typed !== this.state.current()?.label)
      this.state.patch({ label: typed });
  }

  protected async askRemoval(): Promise<void> {
    this.menuOpen.set(false);
    await this.state.askRemoval();
    if (!this.state.removal()) this.focusTab();
  }

  /** Removes the confirmed provider; its tab is gone, so the selected one takes the focus. */
  protected async remove(): Promise<void> {
    await this.state.remove();
    this.focusTab();
  }

  /** The tabs are in the other position of the section. */
  private focusTab(): void {
    const page = this.host.nativeElement.ownerDocument;
    const id = this.state.selectedId();
    setTimeout(() => page.querySelector<HTMLElement>(`[data-testid="provider-tab-${id}"] button`)?.focus());
  }

  private focus(selector: string, select = false): void {
    setTimeout(() => {
      const element = this.host.nativeElement.querySelector<HTMLInputElement>(selector);
      element?.focus();
      if (select) element?.select();
    });
  }
}
