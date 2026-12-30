/**
 * @module harness-commands/ui/components/import
 * @description Import window of the custom commands: files of Claude Code, Codex and OpenCode, into the user folder.
 */
import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfIconComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { harnessSettingsRowButtonClass } from "@decaf-ts/harness-core/ui";
import { USER_SCOPE } from "../../../shared/models/CommandForm.js";
import type {
  CustomCommandHarness,
  CustomCommandHarnessScan,
  CustomCommandImportResult,
} from "../../../shared/types.js";
import { textOf } from "../../helpers/values";
import { DcfHarnessCommandsService } from "../../services/state.service";
import { harnessCommandsImportTheme, type IHarnessCommandsImportTheme } from "./theme";

/**
 * @description Import window (`ngx-decaf-harness-commands-import`)
 * @class DcfHarnessCommandsImportComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-commands-import",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessModalComponent,
    DcfIconComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
  ],
  templateUrl: "./import.component.html",
  styleUrl: "./import.component.scss",
})
export class DcfHarnessCommandsImportComponent {
  protected readonly state = inject(DcfHarnessCommandsService);
  /** Unique id prefix of the form controls. */
  readonly uid = input("dcf-harness-commands-import");
  protected readonly theme: IHarnessCommandsImportTheme = harnessCommandsImportTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  protected readonly textOf = textOf;
  protected readonly userScope = USER_SCOPE;
  protected readonly modeOptions = [
    { value: "copy", text: "settings.commands.importModeCopy" },
    { value: "symlink", text: "settings.commands.importModeSymlink" },
  ];

  protected select(path: string): void {
    const selected = new Set(this.state.importing()?.selected);
    if (!selected.delete(path)) selected.add(path);
    this.state.patchImport({ selected });
  }

  protected selectAll(): void {
    const all = this.state.importable();
    const none = this.state.importing()?.selected.size === all.length;
    this.state.patchImport({ selected: new Set(none ? [] : all) });
  }

  protected toggleGroup(id: CustomCommandHarness): void {
    const open = new Set(this.state.importing()?.open);
    if (!open.delete(id)) open.add(id);
    this.state.patchImport({ open });
  }

  protected countImportable(harness: CustomCommandHarnessScan): number {
    return harness.candidates.filter(({ importable }) => importable).length;
  }

  protected countResults(status: CustomCommandImportResult["status"]): number {
    return this.resultsOf(status).length;
  }

  protected failures(): readonly CustomCommandImportResult[] {
    return this.resultsOf("failed");
  }

  private resultsOf(wanted: CustomCommandImportResult["status"]): readonly CustomCommandImportResult[] {
    return (this.state.importing()?.results ?? []).filter(({ status }) => status === wanted);
  }
}
