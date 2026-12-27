/**
 * @module harness-workspaces/ui/components/info/info.component
 * @description Icon of the session info in the top bar, and its floating box.
 * @summary Mounted in the `actions` region of `WorkspacePageModel`. Off until a conversation with a first message is
 * open. The box is placed by `[dcfOverlayPanel]`; Escape, a click outside and the focus leaving it close it, as in the
 * popover of the generated UI. Another conversation draws new entries, so a late answer for the old one is dropped.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { DcfIconComponent, DcfOverlayPanelDirective, DcfTooltipDirective, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "@decaf-ts/harness-core/ui/common";
import { WorkspaceService } from "../../services/workspace.service";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfHarnessWorkspacesInfoEntriesComponent } from "../info-entries/info-entries.component";
import { INFO_BOX, type InfoBox } from "./info.registry";
import { harnessWorkspacesInfoTheme } from "./theme";

/**
 * @description Session info icon and box (`ngx-decaf-harness-workspaces-info`)
 * @summary A native `button`: the library button has no `aria-disabled`, which keeps the icon that is off in the tab order.
 * @class DcfHarnessWorkspacesInfoComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-info",
  standalone: true,
  imports: [
    DcfIconComponent,
    DcfOverlayPanelDirective,
    DcfTooltipDirective,
    TranslatePipe,
    DcfHarnessWorkspacesInfoEntriesComponent,
  ],
  providers: [{ provide: INFO_BOX, useExisting: DcfHarnessWorkspacesInfoComponent }],
  templateUrl: "./info.component.html",
  styleUrl: "./info.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesInfoComponent implements InfoBox {
  private readonly page = inject(WorkspaceService);
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>("trigger");
  private readonly panel = viewChild<ElementRef<HTMLElement>>("panel");

  protected readonly theme = harnessWorkspacesInfoTheme;
  protected readonly panelId = `dcf-info-${generateRandomValue()}`;
  protected readonly sessionId = computed(() => this.page.activeSessionId());
  /** One list of one, so another conversation draws new entries. */
  protected readonly conversations = computed(() => {
    const id = this.sessionId();
    return id ? [id] : [];
  });
  protected readonly open = signal(false);
  protected readonly values = computed(() => ({
    sessionId: this.sessionId() ?? undefined,
    workspaceId: this.page.activeWorkspaceId() ?? undefined,
    provider: this.page.activeSession()?.provider,
    apiBaseUrl: this.apiBaseUrl,
    apiToken: this.apiToken?.(),
  }));

  constructor() {
    effect(() => {
      if (!this.sessionId()) untracked(() => this.open.set(false));
    });
    effect((onCleanup) => {
      if (!this.open()) return;
      const handleKey = (event: KeyboardEvent): void => {
        if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
        // Only the box closes: the running turn goes on.
        event.preventDefault();
        event.stopPropagation();
        this.close();
      };
      const handleOutside = (event: MouseEvent): void => {
        if (!event.composedPath().includes(this.host.nativeElement)) this.open.set(false);
      };
      const handleFocusIn = (event: FocusEvent): void => {
        const next = event.target as Node | null;
        if (next && !this.host.nativeElement.contains(next)) this.open.set(false);
      };
      // A control that takes itself away (Show more, Try again) leaves the focus on body: give it back to the box.
      const keepFocus = (): void => {
        if (!this.open() || document.activeElement !== document.body) return;
        const panel = this.panel()?.nativeElement;
        if (panel?.isConnected) panel.focus({ preventScroll: true });
      };
      const observer = new MutationObserver(() => keepFocus());
      observer.observe(this.host.nativeElement, { childList: true, subtree: true });
      document.addEventListener("keydown", handleKey, true);
      document.addEventListener("click", handleOutside, true);
      document.addEventListener("focusin", handleFocusIn, true);
      onCleanup(() => {
        observer.disconnect();
        document.removeEventListener("keydown", handleKey, true);
        document.removeEventListener("click", handleOutside, true);
        document.removeEventListener("focusin", handleFocusIn, true);
      });
    });
  }

  /**
   * @description Closes the box and gives the focus back to the icon
   * @summary Only when the focus is on `body` or inside the component: it is never taken from another place, an iframe
   * included.
   * @return {void}
   */
  close(): void {
    this.open.set(false);
    const active = document.activeElement;
    if (active === document.body || this.host.nativeElement.contains(active)) this.button().nativeElement.focus();
  }

  protected handleToggle(): void {
    if (!this.sessionId()) return;
    if (this.open()) {
      this.close();
      return;
    }
    this.open.set(true);
    // After the directive has put the box in the top layer.
    afterNextRender(() => this.panel()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  protected handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.host.nativeElement.contains(next)) this.open.set(false);
  }
}
