/**
 * @module harness-remote/ui/components/line
 * @description The remote control line of the Environment group in the session info box.
 */
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { DcfCheckboxComponent, Dynamic } from "@decaf-ts/for-angular";
import { harnessInfoRowTheme } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import { TranslatePipe } from "@ngx-translate/core";
import { DcfHarnessRemoteInfoService } from "../../services/info.service";
import { switchPosition } from "../../helpers/switch";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-remote-info-line",
  standalone: true,
  imports: [DcfCheckboxComponent, TranslatePipe, HarnessInnerAriaDirective],
  templateUrl: "./line.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: "contents" },
})
export class DcfHarnessRemoteInfoLineComponent {
  protected readonly info = inject(DcfHarnessRemoteInfoService);
  protected readonly rows = harnessInfoRowTheme;
  protected readonly settingsHref = "/settings/remote";
  /** Position of the switch: the clicked one while the attempt runs, then what the state says. */
  protected readonly shown = switchPosition(() => ({
    value: this.info.state()?.status === "on",
    busy: this.info.busy(),
  }));

  protected handleToggle(event: unknown): void {
    const value = (event as { value?: unknown } | null)?.value;
    const next = value === true || String(value) === "true";
    void this.info.toggle(next);
  }
}
