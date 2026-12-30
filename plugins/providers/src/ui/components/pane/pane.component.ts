/**
 * @module harness-providers/ui/components/pane
 * @description Header and save notice of the selected provider.
 * @summary The right position of the providers section holds the form of the model; this component
 * gives what no model does around it. For a list of installed programs (`state.program`) the header
 * has, instead of the test and the menu, what is known of the program, the command to run when
 * something is missing and the switch in a settings row with its help. `part="header"`: name (renamed in place), switch, connection
 * test, Cancel on a new provider, the menu with Rename and Delete and the confirmation of a removal. `part="status"`: the save
 * notice, the failed save with its retry and the failure of an action.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  signal,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  escapeHtml,
  generateRandomValue,
  mergeTheme,
  presentModalConfirm,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent, DcfHarnessSettingsItemComponent } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { copyText } from "../../helpers/clipboard";
import { followTheme } from "../../helpers/theme";
import { textOf } from "../../helpers/values";
import { DRAFT_PROVIDER } from "../../services/providers.service";
import { PROVIDERS_STATE } from "../../services/state";
import { harnessProvidersPaneTheme, type IHarnessProvidersPaneTheme } from "./theme";

/** A row of the provider menu, with what it does. */
interface MenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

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
    DcfHarnessMenuComponent,
    DcfHarnessSettingsItemComponent,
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
  readonly part = input<"header" | "status">("header");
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

  protected readonly state = inject(PROVIDERS_STATE);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly translate = inject(TranslateService);
  protected readonly draftId = DRAFT_PROVIDER;
  protected readonly menuOpen = signal(false);
  /** Values of the translated name of the menu: the provider it belongs to. */
  protected readonly menuLabelParams = computed<Readonly<Record<string, string>>>(() => ({
    provider: this.state.current()?.label ?? "",
  }));
  /** Rows of the provider menu. */
  protected readonly menuItems = computed<readonly MenuItem[]>(() =>
    this.state.current()
      ? [
          { id: "rename", icon: "pencil", label: "harness.ai.providers.rename", run: () => this.startRename() },
          {
            id: "delete",
            icon: "trash",
            label: "harness.ai.providers.remove",
            danger: true,
            separatorBefore: true,
            run: () => void this.askRemoval(),
          },
        ]
      : []
  );
  /** The name being typed; `null` while the title is not an input. */
  protected readonly renaming = signal<string | null>(null);
  /** Command copied last. */
  protected readonly copied = signal<string | null>(null);

  constructor() {
    followTheme(this.enableDarkMode);
    // The tabs control the whole right position: the section around this header, which is a
    // library component with no input for a role.
    afterRenderEffect(() => {
      const label = this.state.current()?.label;
      // The CLIs are collapsible rows, not tabs: their panel is the row's.
      if (this.part() !== "header" || this.state.program) return;
      const panel = this.host.nativeElement.closest("ngx-decaf-section");
      if (!panel) return;
      panel.id = this.state.panelId;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-label", label ?? "");
    });
  }

  protected async copy(command: string): Promise<void> {
    if (await copyText(command)) this.copied.set(command);
  }

  protected toggle(event: unknown): void {
    const enabled = textOf(event) === "true";
    const provider = this.state.current();
    if (provider && enabled !== provider.enabled) this.state.patch({ enabled });
  }

  /** Closes the menu; the menu gives the focus back to its button. */
  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  /** Runs the chosen row. */
  protected handleMenuItem(item: IHarnessMenuItem): void {
    void (item as MenuItem).run?.();
  }

  protected startRename(): void {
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

  /** Drops the new provider. A rename in progress goes with it, or it would rename the next one. */
  protected cancel(): void {
    this.renaming.set(null);
    this.state.cancelDraft();
    this.focusTab();
  }

  /** Asks with the sessions that run on the provider, and removes only on confirm. */
  protected async askRemoval(): Promise<void> {
    await this.state.askRemoval();
    const pending = this.state.removal();
    // A draft is just discarded; a failed read left nothing to confirm.
    if (!pending) return this.focusTab();
    const confirmed = await this.confirmRemoval(
      this.translate.instant("harness.ai.providers.removeTitle", {
        provider: escapeHtml(pending.provider.label),
      }),
      this.removalMessage(pending.sessions)
    );
    // The answer is about the provider that was asked for.
    if (this.state.removal() !== pending) return;
    if (confirmed) await this.state.remove();
    else this.state.removal.set(null);
    // Its tab may be gone: the selected one takes the focus.
    this.focusTab();
  }

  /** The library shows the message as HTML: the titles of the sessions are escaped. */
  private removalMessage(sessions: readonly { title: string }[]): string {
    if (!sessions.length) return this.translate.instant("harness.ai.providers.removeNoPinned");
    const count = this.translate.instant("harness.ai.providers.removeSessions", { count: sessions.length });
    return `${count}<ul>${sessions.map(({ title }) => `<li>${escapeHtml(title)}</li>`).join("")}</ul>`;
  }

  /** The confirmation of the library: whether the user accepted the removal. */
  protected async confirmRemoval(title: string, message: string): Promise<boolean> {
    const modal = await presentModalConfirm(
      {
        title,
        message,
        translatable: false,
        role: "delete",
        buttonColor: "error",
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    const { role } = await modal.onDidDismiss();
    return role === "confirm";
  }

  /**
   * Focuses the selected tab, or the Add provider button when the list is empty. Both are in other
   * positions of the section; the search stays on this page, as the outlet keeps earlier ones.
   */
  private focusTab(): void {
    const page: ParentNode =
      this.host.nativeElement.closest(".ion-page") ?? this.host.nativeElement.ownerDocument;
    const id = this.state.selectedId();
    const add = this.translate.instant("harness.ai.providers.addProvider");
    setTimeout(() => {
      const target = id
        ? page.querySelector<HTMLElement>(`[data-testid="provider-tab-${id}"] button`)
        : [...page.querySelectorAll("button")].find((button) => button.textContent?.trim() === add);
      target?.focus();
    });
  }

  private focus(selector: string, select = false): void {
    setTimeout(() => {
      const element = this.host.nativeElement.querySelector<HTMLInputElement>(selector);
      element?.focus();
      if (select) element?.select();
    });
  }
}
