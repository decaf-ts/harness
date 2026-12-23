/**
 * @module harness-providers/ui/components/list
 * @description The providers screen: the providers as tabs and the selected one.
 * @summary Title and buttons, then one card with the providers on the left and, on the right, the
 * header of the selected one (name, switch, connection test, rename and delete), the model
 * `CustomProvider` drawn by the renderer and the models. It holds what no model gives: the tabs with
 * their status, the actions of a provider and the confirmation of a removal.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
  untracked,
} from "@angular/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCheckboxComponent,
  DcfDropdownComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfRendererComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent, HarnessInnerAriaDirective } from "@harness/ui";
import { CustomProvider } from "../../../shared/models/CustomProvider";
import { PROVIDER_FORM } from "../../handlers/form.handler";
import { textOf } from "../../helpers/values";
import { DRAFT_PROVIDER, DcfHarnessProvidersService } from "../../services/providers.service";
import { DcfHarnessProvidersModelsComponent } from "../models/models.component";
import { harnessProvidersListTheme, type IHarnessProvidersListTheme } from "./theme";

/**
 * @description Providers screen (`ngx-decaf-harness-providers-list`)
 * @class DcfHarnessProvidersListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-providers-list",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfCardComponent,
    DcfCheckboxComponent,
    DcfDropdownComponent,
    DcfEmptyStateComponent,
    DcfHarnessModalComponent,
    HarnessInnerAriaDirective,
    DcfHarnessProvidersModelsComponent,
    DcfIconComponent,
    DcfInputFieldComponent,
    DcfRendererComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessProvidersListComponent implements OnInit, OnDestroy {
  /** Theme slots of the screen. */
  readonly theme: IHarnessProvidersListTheme = harnessProvidersListTheme;
  protected readonly state = inject(DcfHarnessProvidersService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly uid = `dcf-harness-providers-${generateRandomValue()}`;
  protected readonly draftId = DRAFT_PROVIDER;
  protected readonly formGlobals = PROVIDER_FORM.globals;
  /** The renderer types them as functions; a handler class is resolved by the engine. */
  protected readonly formHandlers = PROVIDER_FORM.handlers as unknown as Record<string, () => void>;
  protected readonly menuOpen = signal(false);
  /** The name being typed; `null` while the title is not an input. */
  protected readonly renaming = signal<string | null>(null);

  /** Model of the form, made again only when another provider is selected. */
  protected readonly formModel = computed(() => {
    this.state.formKey();
    const provider = untracked(this.state.current);
    return new CustomProvider(
      (provider
        ? { protocol: provider.protocol, baseUrl: provider.baseUrl }
        : {}) as Partial<CustomProvider>
    );
  });

  /** Reads the providers. */
  ngOnInit(): void {
    void this.state.load();
  }

  /** Leaving the section saves what was typed and forgets a draft the server cannot take. */
  ngOnDestroy(): void {
    this.state.commitForm();
    this.state.discardDraft();
  }

  /** A field was left, or a select changed. */
  protected commit(): void {
    this.state.commitForm();
  }

  /** A select has no native change event. A text field has one, when it is left. */
  protected handleFormEvent(event: unknown): void {
    const { name, event: source } = (event ?? {}) as { name?: unknown; event?: { target?: unknown } };
    const target = source?.target;
    const typed = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
    if (name === "changeEvent" && !typed) this.commit();
  }

  /** Arrows, Home and End move through the providers, as tabs do. */
  protected handleTabKey(event: KeyboardEvent, index: number): void {
    const count = this.state.entries().length;
    const target = {
      ArrowDown: (index + 1) % count,
      ArrowRight: (index + 1) % count,
      ArrowUp: (index - 1 + count) % count,
      ArrowLeft: (index - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    this.state.select(this.state.entries()[target].id);
    this.focusTab();
  }

  protected toggle(checked: unknown): void {
    const enabled = textOf(checked) === "true";
    const provider = this.state.current();
    if (provider && enabled !== provider.enabled) this.state.patch({ enabled });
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

  protected askRemoval(): void {
    this.menuOpen.set(false);
    void this.state.askRemoval().then(() => {
      if (!this.state.removal()) this.focusTab();
    });
  }

  /** Removes the confirmed provider; its tab is gone, so the selected one takes the focus. */
  protected async remove(): Promise<void> {
    await this.state.remove();
    this.focusTab();
  }

  private focusTab(): void {
    this.focus('[role="tab"][aria-selected="true"]');
  }

  private focus(selector: string, select = false): void {
    setTimeout(() => {
      const element = this.host.nativeElement.querySelector<HTMLInputElement>(selector);
      element?.focus();
      if (select) element?.select();
    });
  }
}
