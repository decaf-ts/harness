/**
 * @module harness-board/ui/components/columns
 * @description Rows of the board columns, in Settings, Board.
 * @summary Each row is a settings item with its origin, its visibility switch and a menu with the
 * row actions; the settings card draws the wait and the failure. The list holds the delete question
 * and the create and edit window. The title, the buttons, the scope and the count are in the layout
 * model. The rows read the state of `DcfHarnessBoardColumnsService` and start it on each visit.
 */
import { SlicePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  type OnInit,
  afterEveryRender,
  computed,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import type { FormGroup } from "@angular/forms";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfCrudFieldComponent,
  DcfIconComponent,
  DcfRendererComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessMenuComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
  nameRefreshButton,
} from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import {
  DcfHarnessModalComponent,
  DcfHarnessModalSectionComponent,
  HARNESS_PAGE_UPDATES,
} from "@decaf-ts/harness-core/ui/common";
import type { BoardColumn } from "@decaf-ts/harness-core/ui/common";
import { BOARD_UPDATES } from "@decaf-ts/harness/shared";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import {
  BoardColumnForm,
  setSourceOptions,
  setStatusOptions,
} from "../../../shared/models/BoardColumnForm.js";
import { BoardColumnsHandler } from "../../handlers/columns.handler";
import { HARNESS_BOARD_COLUMN_CONFIRM } from "../../helpers/confirm";
import { DcfHarnessBoardColumnsService } from "../../services/columns.service";
import { harnessBoardColumnsTheme, type IHarnessBoardColumnsTheme } from "./theme";

// The fields are drawn by name: the reference keeps the component in the build.
void DcfCrudFieldComponent;

/** The open row menu and the button it hangs from. */
interface OpenRowMenu {
  readonly row: BoardColumn;
  readonly anchor: HTMLElement;
}

/**
 * @description Columns of the board (`ngx-decaf-harness-board-columns`)
 * @class DcfHarnessBoardColumnsComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-board-columns",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessMenuComponent,
    DcfHarnessModalComponent,
    DcfHarnessModalSectionComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfIconComponent,
    DcfRendererComponent,
    DcfTranslatePipe,
    SlicePipe,
  ],
  templateUrl: "./columns.component.html",
  styleUrl: "./columns.component.scss",
})
export class DcfHarnessBoardColumnsComponent implements OnInit {
  protected readonly state = inject(DcfHarnessBoardColumnsService);
  /** Unique id prefix of the form controls. */
  readonly uid = input("dcf-harness-board-columns");
  protected readonly theme: IHarnessBoardColumnsTheme = harnessBoardColumnsTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly updates = inject(HARNESS_PAGE_UPDATES, { optional: true });
  private readonly confirmColumn = inject(HARNESS_BOARD_COLUMN_CONFIRM);
  private readonly renderer = viewChild(DcfRendererComponent);
  private readonly destroyRef = inject(DestroyRef);
  /** The open row menu, for the template. */
  protected readonly openMenu = signal<OpenRowMenu | null>(null);
  /** Row the open menu acts on; kept when the menu emits its close before the select. */
  private readonly menuRow = signal<BoardColumn | null>(null);

  /** The open window with the model and the options that draw it. */
  protected readonly window = computed(() => {
    const open = this.state.form();
    if (!open) return null;
    // Read by the select fields when they are drawn.
    setStatusOptions(untracked(this.state.statusOptions));
    setSourceOptions(untracked(this.state.sourceOptions));
    const { title, status, source } = open;
    return {
      ...open,
      model: new BoardColumnForm({ title, status, source }),
      globals: {
        operation: open.id ? "update" : "create",
        locale: "harness.board.settings",
        buttons: { clear: false },
        theme: { buttonsGrid: "hidden" },
      },
    };
  });

  /** Enter in a field saves, as the button does. */
  protected readonly handlers = {
    [ComponentEventNames.Submit]: (): Promise<void> => this.save(),
  };

  constructor() {
    // The refresh button over the card is the library icon, which translates no label and takes
    // none from the model: it is named here, in the language of the moment, after every render
    // because the heading may be drawn after this component.
    const label = toSignal(this.translate.stream("harness.board.settings.refresh"), { initialValue: "" });
    afterEveryRender(() => nameRefreshButton(this.host.nativeElement, label()));
    this.destroyRef.onDestroy(() => {
      if (BoardColumnsHandler.state === this.state) BoardColumnsHandler.state = undefined;
    });
    const stop = this.updates?.observe(BOARD_UPDATES, "all", () => {
      void this.state.load(true);
    });
    if (stop) this.destroyRef.onDestroy(stop);
  }

  ngOnInit(): void {
    // The buttons of the layout have no injector to find it.
    BoardColumnsHandler.state = this.state;
    const params = this.route?.snapshot?.queryParamMap;
    void this.state.start(params?.get("projectId") ?? "", params?.get("edit") ?? null);
  }

  /** Rows of the menu of a column, with the moves disabled at the ends of the visible list. */
  protected menuItems(row: BoardColumn): IHarnessMenuItem[] {
    const visible = this.state.rows().filter((column) => column.hidden !== true);
    const index = visible.findIndex((column) => column.id === row.id);
    return [
      { id: "up", label: "harness.board.settings.up", disabled: index <= 0 },
      {
        id: "down",
        label: "harness.board.settings.down",
        disabled: index < 0 || index >= visible.length - 1,
      },
      { id: "edit", label: "harness.board.settings.edit" },
      row.origin === "person"
        ? { id: "delete", label: "harness.board.settings.delete", danger: true, separatorBefore: true }
        : { id: "reset", label: "harness.board.settings.reset", separatorBefore: true },
    ];
  }

  /** Translation key of the badge saying who owns the column. */
  protected originKey(row: BoardColumn): string {
    return `harness.board.settings.origin.${row.origin}`;
  }

  /** One muted line: the status it holds, its source and its project, joined by a dot. */
  protected rowLine(row: BoardColumn): string {
    const parts = [
      this.translate.instant("harness.board.settings.holds", {
        status: this.translate.instant(`harness.board.status.${row.status}`),
      }),
    ];
    if (row.sourceId) {
      parts.push(
        this.translate.instant("harness.board.settings.receives", {
          source: this.state.sourceTitle(row.sourceId),
        })
      );
    }
    if (row.projectId) parts.push(this.state.projectName(row.projectId));
    return parts.join(" · ");
  }

  /** Opens the menu of a row under its button, or closes it when it is already open. */
  protected toggleMenu(row: BoardColumn, anchor: HTMLElement): void {
    if (this.openMenu()?.row.id === row.id) {
      this.openMenu.set(null);
      return;
    }
    this.menuRow.set(row);
    this.openMenu.set({ row, anchor });
  }

  /** Closes the menu; the menu gives the focus back to its button. */
  protected closeMenu(): void {
    this.openMenu.set(null);
  }

  /** Runs the chosen row of a column menu. */
  protected selectMenu(item: IHarnessMenuItem): void {
    const row = this.menuRow();
    if (!row) return;
    switch (item.id) {
      case "up":
        void this.state.move(row, -1);
        break;
      case "down":
        void this.state.move(row, 1);
        break;
      case "edit":
        this.state.openEdit(row);
        break;
      case "delete":
        void this.state.remove(row, () => this.confirmDelete(row));
        break;
      case "reset":
        void this.state.remove(row);
        break;
    }
  }

  /** Asks before deleting a column of a person. */
  private confirmDelete(row: BoardColumn): Promise<boolean> {
    return this.confirmColumn(this.translate, this.injector, row.title);
  }

  /** Saves the open window and reports a refusal over the form. */
  protected save(): Promise<void> {
    return this.state.save(this.group()?.value ?? {});
  }

  private group(): FormGroup | undefined {
    return (this.renderer() as unknown as { ownedSession?: { formGroup?: FormGroup } } | undefined)?.ownedSession
      ?.formGroup;
  }
}
