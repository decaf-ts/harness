/**
 * @module harness-dummy/ui/components/board-button
 * @description The button the dummy plugin adds to the bar of the board.
 * @summary Example of a panel of the slot `board.toolbar`: it declares the three inputs of the slot and shows the id of the
 * project of the board in the title of its button.
 */
import { ChangeDetectionStrategy, Component, input, model } from "@angular/core";
import { DcfButtonComponent, DcfTranslatePipe, Dynamic, generateRandomValue } from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";

/**
 * @description Board button of the dummy plugin (`ngx-decaf-harness-dummy-board-button`)
 * @class DcfHarnessDummyBoardButtonComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-dummy-board-button",
  standalone: true,
  imports: [DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./board-button.component.html",
  styleUrl: "./board-button.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessDummyBoardButtonComponent implements IDecafComponent {
  /** Caller-provided classes, on the button. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-dummy-board-button-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Shared contract; the button follows the palette of the media service. */
  readonly enableDarkMode = input(true);
  /** Project of the board; shown in the title of the button. */
  readonly projectId = input<string | null | undefined>(undefined);
  /** Workspace of the board. */
  readonly workspaceId = input<string | null | undefined>(undefined);
  /** Conversation of the board. */
  readonly sessionId = input<string | null | undefined>(undefined);
}
