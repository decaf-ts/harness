/**
 * @module components/root-shell/absolute
 * @description Absolute region of the root shell.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from "@angular/core";
import type { IShellAbsoluteTheme } from "./theme";
import { shellAbsoluteTheme } from "./theme";

/**
 * @description Absolute region of the root shell.
 * @summary Overlay layer over the whole shell; only its children take clicks. The host is `display: contents`, so the inner element is the shell grid
 * item. `visibility` is a model so the shell and its parent react to layout changes;
 * `layoutHidden` is set by the shell while another region takes the space (expand mode).
 *
 * @class ShellAbsoluteComponent
 */
@Component({
  selector: "app-shell-absolute",
  standalone: true,
  templateUrl: "./absolute.component.html",
  styleUrl: "./absolute.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellAbsoluteComponent {
  /** Theme slots of the region. */
  readonly theme: IShellAbsoluteTheme = shellAbsoluteTheme;

  /** Whether the region is shown. */
  readonly visibility = model(true);
  /** Hidden by the shell layout (e.g. expand mode) without changing `visibility`. */
  readonly layoutHidden = input(false);

  /** Whether the region is rendered visible. */
  protected readonly shown = computed(
    () => this.visibility() && !this.layoutHidden()
  );
}
