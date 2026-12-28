/**
 * @module harness-remote/ui/components/about
 * @description What an admitted device can do, in the last card of the page.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from "@angular/core";
import { DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessSettingsCardComponent } from "@decaf-ts/harness-core/ui";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { remoteAboutTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-about",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfTranslatePipe, DcfHarnessSettingsCardComponent],
  templateUrl: "./about.component.html",
  host: { class: "block w-full" },
})
export class DcfHarnessRemoteAboutComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteAboutTheme;

  constructor() {
    this.page.attach(inject(DestroyRef));
  }
}
