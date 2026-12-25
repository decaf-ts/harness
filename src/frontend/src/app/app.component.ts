import {
  DestroyRef,
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from "@angular/core";
import { DOCUMENT } from "@angular/common";
import { installConfirmModalFocus } from "./utils/confirm-modal";
import { DcfTranslatePipe } from "@decaf-ts/for-angular";
import { IonRouterOutlet } from "@ionic/angular";
import { SLOT_REGISTRY, DcfHarnessSlotOutletComponent } from "@decaf-ts/harness-core/ui/slots";
import { HarnessPreferencesService } from "@harness/ui";
import { ShellMenuFooterComponent } from "./components/menu-footer/shell-menu-footer.component";
import { appTheme } from "./app.theme";
import { MenuService } from "./services/menu.service";
import {
  SHELL_SLOTS,
  ShellSlotDirective,
} from "./components/shell/slot.directive";
import type { ShellSlot } from "./components/shell/slot.directive";
import { RootShellComponent } from "./components/shell/root-shell.component";
import { Router } from "@angular/router";
import { setHarnessApiToken } from "./services/harness-api.client";

/** Regions rendered through slot outlets; `main` stays the router outlet. */
const OUTLET_SLOTS: readonly ShellSlot[] = SHELL_SLOTS.filter(
  (slot) => slot !== "main"
);

@Component({
  selector: "ngx-harness-root",
  standalone: true,
  imports: [
    RootShellComponent,
    ShellSlotDirective,
    DcfHarnessSlotOutletComponent,
    ShellMenuFooterComponent,
    DcfTranslatePipe,
    IonRouterOutlet,
  ],
  templateUrl: "./app.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppComponent {
  readonly theme = appTheme;
  protected readonly menuService = inject(MenuService);
  private readonly registry = inject(SLOT_REGISTRY);
  /** Loads the workspace/branding preferences once at app boot. */
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly router = inject(Router);
  private readonly slotRevision = signal(0);

  constructor() {
    inject(DestroyRef).onDestroy(installConfirmModalFocus(inject(DOCUMENT)));
    for (const slot of OUTLET_SLOTS) {
      this.registry.subscribe(`shell.${slot}`, () =>
        this.slotRevision.update((value) => value + 1)
      );
    }
  }

  /**
   * @description Reports whether a shell slot has at least one active entry.
   * @summary Keeps empty region outlets out of the root shell content so `ShellSlotDirective`
   * does not see the region as projected and the shell keeps hiding empty regions.
   * @param {ShellSlot} slot - Region slot name.
   * @returns {boolean} True when the slot currently has entries.
   */
  protected hasSlotEntries(slot: ShellSlot): boolean {
    this.slotRevision();
    return this.registry.entriesOfSlot(`shell.${slot}`).length > 0;
  }

  /**
   * @description Handles the shell logout action.
   * @summary Clears the stored bearer token and opens the login page.
   * @returns {Promise<void>} resolves after navigation completes.
   */
  protected async handleLogout(): Promise<void> {
    setHarnessApiToken(undefined);
    await this.router.navigateByUrl("/login");
  }
}
