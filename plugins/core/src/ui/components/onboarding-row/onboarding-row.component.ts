/**
 * @module harness-core/ui/components/onboarding-row
 * @description Row of Settings > General that opens the onboarding window again.
 * @summary The settings item draws the label and the description; this row draws only the "Open" button,
 * which leads to `/onboarding`. The window decides whether it is opened again (step 1, "Back to Settings",
 * storing nothing) or continues a first run; the row stores nothing and knows no plugin.
 */
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { Router } from "@angular/router";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import type { IHarnessOnboardingRowTheme } from "./theme";
import { harnessOnboardingRowTheme } from "./theme";

/**
 * @description Onboarding row of Settings > General (`ngx-decaf-harness-onboarding-row`)
 * @class DcfHarnessOnboardingRowComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-onboarding-row",
  standalone: true,
  imports: [DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./onboarding-row.component.html",
  styleUrl: "./onboarding-row.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessOnboardingRowComponent {
  /** Tailwind class slots of the row. */
  readonly theme: IHarnessOnboardingRowTheme = harnessOnboardingRowTheme;
  private readonly router = inject(Router);

  /**
   * @description Opens the onboarding window
   * @return {void}
   * @method
   */
  protected open(): void {
    void this.router.navigateByUrl("/onboarding");
  }
}
