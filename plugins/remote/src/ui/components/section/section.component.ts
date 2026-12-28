/**
 * @module harness-remote/ui/components/section
 * @description The alerts and cards of the remote control settings, in one column.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic, DcfAlertComponent } from "@decaf-ts/for-angular";
import { DcfHarnessApprovalQuestionComponent, DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessModalComponent, type HarnessApprovalPrompt } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { DcfHarnessRemoteCloudflareComponent } from "../cloudflare/cloudflare.component";
import { DcfHarnessRemoteDevicesComponent } from "../devices/devices.component";
import { DcfHarnessRemoteEntryPinComponent } from "../entry-pin/entry-pin.component";
import { DcfHarnessRemoteQrComponent } from "../qr/qr.component";
import { DcfHarnessRemoteRequestsComponent } from "../requests/requests.component";
import { DcfHarnessRemoteSettingsComponent } from "../settings/settings.component";
import { remoteSectionTheme } from "./theme";

/** Draws the groups in order; a group with nothing to show leaves no space. */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-section",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfTranslatePipe,
    DcfHarnessApprovalQuestionComponent,
    DcfHarnessModalComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessRemoteCloudflareComponent,
    DcfHarnessRemoteDevicesComponent,
    DcfHarnessRemoteEntryPinComponent,
    DcfHarnessRemoteQrComponent,
    DcfHarnessRemoteRequestsComponent,
    DcfHarnessRemoteSettingsComponent,
  ],
  templateUrl: "./section.component.html",
  host: { "[class]": "theme.cards" },
})
export class DcfHarnessRemoteSectionComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteSectionTheme;
  /** The confirmation PIN, of unknown length. */
  protected readonly pinPrompt: HarnessApprovalPrompt = { secret: "pin", pinLength: 0 };

  constructor() {
    this.page.attach(inject(DestroyRef));
  }
}
