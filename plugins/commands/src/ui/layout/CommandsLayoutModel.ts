/**
 * @module harness-commands/ui/layout/CommandsLayoutModel
 * @description Layout of the commands section of the settings: the list, which draws its own title and card.
 */
import { model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessCommandsListComponent } from "../components/list/list.component";

/**
 * @description Commands section
 * @class CommandsLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank" })
@model()
export class CommandsLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and card. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [DcfSectionComponent, DcfHarnessCommandsListComponent];

  constructor(args: ModelArg<CommandsLayoutModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessCommandsListComponent, "main")
  list!: string;
}
