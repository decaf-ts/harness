/**
 * @module harness-voice/ui
 * @description Client entry of the voice plugin (`@decaf-ts/harness-voice/ui`).
 */
export { DcfHarnessVoiceMicButtonComponent } from "./components/mic-button/mic-button.component";
export { DcfHarnessVoiceCaptureBarComponent } from "./components/capture-bar/capture-bar.component";
export { DcfHarnessVoiceEngineBadgesComponent } from "./components/engine-badges/engine-badges.component";
export { DcfHarnessVoiceSectionComponent } from "./components/section/section.component";
export { VoiceLayoutModel } from "./layout/VoiceLayoutModel";
export { DictationRun } from "./helpers/dictation";
export type { DictationOptions, DictationPhase, DictationResult, DictationSettings } from "./helpers/dictation";
export { VoiceCaptureError, type VoiceCaptureFailure } from "./helpers/capture-error";
