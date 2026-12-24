/**
 * @module harness-voice/ui/layout/VoiceLayoutModel
 * @description Layout of the voice section of the settings.
 * @summary `top` the title and the state of the reading, `main` the cards, which one component
 * draws so that a hidden card leaves no space. Each card draws its own title.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@decaf-ts/harness-core/ui/slots";
import { DcfHarnessVoiceSectionComponent } from "../components/section/section.component";
import { DcfHarnessVoiceStateComponent } from "../components/state/state.component";

/** The title of the section, and whether the settings are being read. */
@uilayout("ngx-decaf-section", 1)
@model()
export class VoiceHeadingModel extends Model {
  constructor(args: ModelArg<VoiceHeadingModel> = {}) {
    super(args);
  }

  @uielement("ngx-decaf-card-title", { ...harnessSettingsHeading.title, content: "voice.settings.title" })
  top!: string;

  @uislot(DcfHarnessVoiceStateComponent)
  main!: string;
}

/**
 * @description Voice section of the settings
 * @class VoiceLayoutModel
 * @extends HarnessLayoutModel
 */
@uilayout("ngx-decaf-section", 1, 1, { body: "blank", breakpoint: "medium" })
@model()
export class VoiceLayoutModel extends HarnessLayoutModel {
  /** Read by the settings page: the section draws its own title and cards. */
  static readonly ownCard = true;
  // Components drawn by name: listed here, the build keeps them.
  static ngxProviders = [
    DcfSectionComponent,
    DcfHarnessVoiceStateComponent,
    DcfHarnessVoiceSectionComponent,
  ];

  constructor(args: ModelArg<VoiceLayoutModel> = {}) {
    super(args);
  }

  @uislot(VoiceHeadingModel)
  override top!: string;

  @uislot(DcfHarnessVoiceSectionComponent)
  override main!: string;
}
