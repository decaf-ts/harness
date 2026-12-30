/**
 * @module harness-commands/ui/components/list
 * @description Rows of the custom commands, in Settings > Commands.
 * @summary Each row is a settings item with a switch, a preview and a delete button, and the commands created
 * here an edit button. The settings card draws the wait and the failure; the list draws the empty state and holds
 * the two windows. The title, the buttons, the scope and the search are in the layout model. It also names the
 * refresh button of the heading, a library icon button that translates no label, and the search field.
 */
import { SlicePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EnvironmentInjector,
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
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsPreviewComponent,
  DcfHarnessSettingsRowsComponent,
  focusAfterDelete,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  nameRefreshButton,
  nameSettingsSearch,
} from "@decaf-ts/harness-core/ui";
import type { CustomCommandRow } from "../../../shared/types.js";
import { confirmCommandDelete } from "../../helpers/confirm";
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
    DcfHarnessSettingsEmptyComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessCommandsFormComponent,
    DcfHarnessCommandsImportComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsPreviewComponent,
    DcfHarnessSettingsRowsComponent,
    DcfIconComponent,
    DcfTranslatePipe,
    SlicePipe,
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
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  protected readonly confirmDelete = (linked?: boolean): Promise<boolean> =>
    confirmCommandDelete(this.translate, this.injector, linked);

  constructor() {
    // The refresh button over the card is the library icon, which translates no label and takes
    // none from the model, and the search field of the filter line takes no accessible name from it:
    // both are named here, in the language of the moment. After every render, because the heading and
    // the search may be drawn after this list.
    const label = toSignal(this.translate.stream("settings.commands.refresh"), { initialValue: "" });
    const search = toSignal(this.translate.stream("settings.commands.search"), { initialValue: "" });
    afterEveryRender(() => {
      nameRefreshButton(this.host.nativeElement, label());
      nameSettingsSearch(this.host.nativeElement, search());
    });
  }

  ngOnInit(): void {
    // The buttons of the layout have no injector to find it.
    CommandsHeadingHandler.state = this.state;
    void this.state.start();
  }

  /** Delete from a row; the focus stays in the list. */
  protected async remove(row: CustomCommandRow, index: number): Promise<void> {
    await this.state.removeRow(row, () => this.confirmDelete(row.origin === "symlink"));
    const host = this.host.nativeElement;
    // The search field is drawn by the layout, outside this list.
    const page: ParentNode = host.closest(".ion-page") ?? host.ownerDocument;
    focusAfterDelete(this.injector, host, "commands-row-delete", index, () =>
      page.querySelector<HTMLElement>('input[type="search"]')
    );
  }

  /** Translation key of the badge telling where a row comes from. */
  protected originKey(row: CustomCommandRow): string {
    return row.harness ? `settings.commands.harness.${row.harness}` : `settings.commands.scope.${row.scope}`;
  }
}
