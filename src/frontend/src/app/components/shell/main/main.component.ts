/**
 * @module components/root-shell/main
 * @description Main region of the root shell.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from "@angular/core";
import type { IShellMainTheme } from "./theme";
import { shellMainTheme } from "./theme";

/**
 * @description Main region of the root shell.
 * @summary Main region: fills the free height and scrolls; never narrower than `minWidth`. The host is `display: contents`, so the inner element is the shell grid
 * item. `visibility` is a model so the shell and its parent react to layout changes;
 * `layoutHidden` is set by the shell while another region takes the space (expand mode).
 *
 * @class ShellMainComponent
 */
@Component({
  selector: "app-shell-main",
  standalone: true,
  templateUrl: "./main.component.html",
  styleUrl: "./main.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellMainComponent {
  /** Theme slots of the region. */
  readonly theme: IShellMainTheme = shellMainTheme;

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
