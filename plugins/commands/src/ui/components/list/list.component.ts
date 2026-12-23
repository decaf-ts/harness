/**
 * @module harness-commands/ui/components/list
 * @description Rows of the custom commands, in Settings > Commands.
 * @summary A list the library has no component for: each row has a switch, and the commands created here an
 * edit button. It draws also the loading, failure and empty states, and holds the two windows. The title, the
 * buttons, the scope and the search are in the layout model. It also names the refresh button of the heading, a
 * library icon button that translates no label.
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  type OnInit,
  afterEveryRender,
  inject,
  input,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import type { CustomCommandRow } from "../../../shared/types.js";
import { CommandsHeadingHandler } from "../../handlers/heading.handler";
import { DcfHarnessCommandsService } from "../../services/state.service";
import { DcfHarnessCommandsFormComponent } from "../form/form.component";
import { DcfHarnessCommandsImportComponent } from "../import/import.component";
import { harnessCommandsListTheme, type IHarnessCommandsListTheme } from "./theme";

/**
 * @description List of the custom commands (`ngx-decaf-harness-commands-list`)
 * @class DcfHarnessCommandsListComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-commands-list",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfEmptyStateComponent,
    DcfHarnessCommandsFormComponent,
    DcfHarnessCommandsImportComponent,
    DcfIconComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./list.component.html",
  styleUrl: "./list.component.scss",
})
export class DcfHarnessCommandsListComponent implements OnInit {
  protected readonly state = inject(DcfHarnessCommandsService);
  /** Unique id prefix of the form controls. */
  readonly uid = input("dcf-harness-commands-list");
  protected readonly theme: IHarnessCommandsListTheme = harnessCommandsListTheme;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // The refresh button over the frame is the library icon, which translates no label and takes
    // none from the model: it is named here, in the language of the moment. After every render, because
    // the heading may be drawn after this list.
    const label = toSignal<string>(inject(TranslateService).stream("settings.commands.refresh"));
    afterEveryRender(() => {
      const name = label();
      const page: ParentNode = this.host.nativeElement.closest(".ion-page") ?? this.host.nativeElement.ownerDocument;
      const button = page.querySelector('ngx-decaf-icon button use[href$="#tabler-refresh"]')?.closest("button");
      if (name) button?.setAttribute("aria-label", name);
    });
  }

  ngOnInit(): void {
    // The buttons of the layout have no injector to find it.
    CommandsHeadingHandler.state = this.state;
    void this.state.start();
  }

  /** Translation key of the badge telling where a row comes from. */
  protected originKey(row: CustomCommandRow): string {
    return row.harness ? `settings.commands.harness.${row.harness}` : `settings.commands.scope.${row.scope}`;
  }
}
