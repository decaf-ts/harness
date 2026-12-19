/**
 * @module components/root-shell/top
 * @description Top region of the root shell.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  model,
} from "@angular/core";
import type { IShellTopTheme } from "./theme";
import { shellTopTheme } from "./theme";

/**
 * @description Top region of the root shell.
 * @summary Title/actions row above the header; takes no space when empty. The host is `display: contents`, so the inner element is the shell grid
 * item. `visibility` is a model so the shell and its parent react to layout changes;
 * `layoutHidden` is set by the shell while another region takes the space (expand mode).
 *
 * @class ShellTopComponent
 */
@Component({
  selector: "app-shell-top",
  standalone: true,
  templateUrl: "./top.component.html",
  styleUrl: "./top.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellTopComponent {
  /** Theme slots of the region. */
  readonly theme: IShellTopTheme = shellTopTheme;

  /** Whether the region is shown. */
  readonly visibility = model(true);
  /** Hidden by the shell layout (e.g. expand mode) without changing `visibility`. */
  readonly layoutHidden = input(false);

  /** Whether the region is rendered visible. */
  protected readonly shown = computed(
    () => this.visibility() && !this.layoutHidden()
  );
}
