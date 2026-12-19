/**
 * @module components/root-shell/bottom
 * @description Bottom region of the root shell.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from "@angular/core";
import type { IShellBottomTheme } from "./theme";
import { shellBottomTheme } from "./theme";

/**
 * @description Bottom region of the root shell.
 * @summary Composer row below main; never narrower than `minWidth`; takes no space when empty. The host is `display: contents`, so the inner element is the shell grid
 * item. `visibility` is a model so the shell and its parent react to layout changes;
 * `layoutHidden` is set by the shell while another region takes the space (expand mode).
 *
 * @class ShellBottomComponent
 */
@Component({
  selector: "app-shell-bottom",
  standalone: true,
  templateUrl: "./bottom.component.html",
  styleUrl: "./bottom.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellBottomComponent {
  /** Theme slots of the region. */
  readonly theme: IShellBottomTheme = shellBottomTheme;

  /** Whether the region is shown. */
  readonly visibility = model(true);
  /** Minimum width in pixels; the shell clamps neighbouring resizes so this region keeps it. */
  readonly minWidth = model(360);
  /** Hidden by the shell layout (e.g. expand mode) without changing `visibility`. */
  readonly layoutHidden = input(false);

  /** Whether the region is rendered visible. */
  protected readonly shown = computed(
    () => this.visibility() && !this.layoutHidden()
  );
}
