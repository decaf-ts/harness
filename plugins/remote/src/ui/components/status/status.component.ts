/**
 * @module harness-remote/ui/components/status
 * @description The state of remote control and its main action, at the right of the title.
 */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic } from "@decaf-ts/for-angular";
import { DcfHarnessRemotePageService } from "../../services/page.service";
import { remoteStatusTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-status",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./status.component.html",
})
export class DcfHarnessRemoteStatusComponent {
  protected readonly page = inject(DcfHarnessRemotePageService);
  protected readonly theme = remoteStatusTheme;

  constructor() {
    this.page.attach(inject(DestroyRef));
  }
}
