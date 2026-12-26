/**
 * @module components/root-shell/footer
 * @description Footer region of the root shell.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
  output,
} from "@angular/core";
import { DcfButtonComponent, DcfIconComponent, DcfTooltipDirective } from "@decaf-ts/for-angular";
import { TranslatePipe } from "@ngx-translate/core";
import { ShellResizeHandleComponent } from "../resize-handle/resize-handle.component";
import type { IShellFooterTheme } from "./theme";
import { shellFooterTheme } from "./theme";

/**
 * @description Footer region of the root shell.
 * @summary Status bar at the bottom of the center column, resizable from its top edge.
 * The host is `display: contents`, so the inner element is the shell grid item; the shell
 * reads `height` into its grid track. `visibility`, `resizable` and `height` are models so the shell
 * and its parent react to layout changes; `available` gates the region (inherited shell input).
 * A close button floats at the top right corner of the shown region and emits `closed`; the shell hides it.
 *
 * @class ShellFooterComponent
 */
@Component({
  selector: "app-shell-footer",
  standalone: true,
  imports: [DcfButtonComponent, DcfIconComponent, DcfTooltipDirective, ShellResizeHandleComponent, TranslatePipe],
  templateUrl: "./footer.component.html",
  styleUrl: "./footer.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellFooterComponent {
  /** Theme slots of the region. */
  readonly theme: IShellFooterTheme = shellFooterTheme;

  /** Whether the region is shown. */
  readonly visibility = model(true);
  /** Whether the region can be resized from its inner edge. */
  readonly resizable = model(true);
  /** Size in pixels. */
  readonly height = model(36);
  /** Whether the region is available at all (gated by the shell). */
  readonly available = input(true);
  /** Lower size bound in pixels. */
  readonly minHeight = input(28);
  /** Upper size bound in pixels (the shell passes the bound that keeps main's minWidth). */
  readonly maxHeight = input(400);
  /** DOM id of the region, referenced by the shell toggle `aria-controls`. */
  readonly regionId = input("");
  /** Accessible label of the region. */
  readonly label = input("Status");
  /** Accessible label of the resize handle. */
  readonly resizeLabel = input("Resize");
  /** The close button of the region was used. */
  readonly closed = output<void>();

  /** Whether the region is rendered visible. */
  protected readonly shown = computed(
    () => this.available() && this.visibility()
  );
}
