/**
 * @module harness-voice/ui/layout/VoiceLayoutModel
 * @description Layout of the voice section of the settings.
 * @summary `top` the title and the state of the reading, then seven cards in order, three positions
 * of `main` and `bottom` more than the six of one model. Each card draws its own title.
 */
import { Model, model, type ModelArg } from "@decaf-ts/decorator-validation";
import { uielement, uilayout } from "@decaf-ts/ui-decorators";
import { DcfSectionComponent } from "@decaf-ts/for-angular";
import { harnessSettingsHeading } from "@decaf-ts/harness-core/ui";
import { HarnessLayoutModel, uislot } from "@harness/slots";
import { DcfHarnessVoiceAccelerationComponent } from "../components/acceleration/acceleration.component";
import { DcfHarnessVoiceCaptureTestComponent } from "../components/capture-test/capture-test.component";
import { DcfHarnessVoiceHealthComponent } from "../components/health/health.component";
import { DcfHarnessVoiceMicrophoneComponent } from "../components/microphone/microphone.component";
import { DcfHarnessVoiceModelsComponent } from "../components/models/models.component";
import { DcfHarnessVoiceRecognitionComponent } from "../components/recognition/recognition.component";
import { DcfHarnessVoiceShortcutComponent } from "../components/shortcut/shortcut.component";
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

/** The first four cards. */
@uilayout("ngx-decaf-section", 1)
@model()
export class VoiceSetupModel extends Model {
  constructor(args: ModelArg<VoiceSetupModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessVoiceAccelerationComponent)
  top!: string;

  @uislot(DcfHarnessVoiceMicrophoneComponent)
  main!: string;

  @uislot(DcfHarnessVoiceRecognitionComponent)
  bottom!: string;

  @uislot(DcfHarnessVoiceModelsComponent)
  footer!: string;
}

/** The last three cards. */
@uilayout("ngx-decaf-section", 1)
@model()
export class VoiceUseModel extends Model {
  constructor(args: ModelArg<VoiceUseModel> = {}) {
    super(args);
  }

  @uislot(DcfHarnessVoiceCaptureTestComponent)
  top!: string;

  @uislot(DcfHarnessVoiceShortcutComponent)
  main!: string;

  @uislot(DcfHarnessVoiceHealthComponent)
  bottom!: string;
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
    DcfHarnessVoiceAccelerationComponent,
    DcfHarnessVoiceMicrophoneComponent,
    DcfHarnessVoiceRecognitionComponent,
    DcfHarnessVoiceModelsComponent,
    DcfHarnessVoiceCaptureTestComponent,
    DcfHarnessVoiceShortcutComponent,
    DcfHarnessVoiceHealthComponent,
  ];

  constructor(args: ModelArg<VoiceLayoutModel> = {}) {
    super(args);
  }

  @uislot(VoiceHeadingModel)
  override top!: string;

  @uislot(VoiceSetupModel)
  override main!: string;

  @uislot(VoiceUseModel)
  override bottom!: string;
}
