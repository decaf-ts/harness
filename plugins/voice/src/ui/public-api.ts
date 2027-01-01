/**
 * @module harness-voice/ui
 * @description Client entry of the voice plugin (`@decaf-ts/harness-voice/ui`).
 */
export { DcfHarnessVoiceMicButtonComponent } from "./components/mic-button/mic-button.component";
export { DcfHarnessVoiceCaptureBarComponent } from "./components/capture-bar/capture-bar.component";
export { DcfHarnessVoiceEngineBadgesComponent } from "./components/engine-badges/engine-badges.component";
export { DcfHarnessVoiceAccelerationComponent } from "./components/acceleration/acceleration.component";
export { DcfHarnessVoiceCaptureTestComponent } from "./components/capture-test/capture-test.component";
export { DcfHarnessVoiceHealthComponent } from "./components/health/health.component";
export { DcfHarnessVoiceMicrophoneComponent } from "./components/microphone/microphone.component";
export { DcfHarnessVoiceModelsComponent } from "./components/models/models.component";
export { DcfHarnessVoiceRecognitionComponent } from "./components/recognition/recognition.component";
export { DcfHarnessVoiceShortcutComponent } from "./components/shortcut/shortcut.component";
export { DcfHarnessVoiceStateComponent } from "./components/state/state.component";
export { DcfHarnessVoiceSectionComponent } from "./components/section/section.component";
export { VoiceLayoutModel } from "./layout/VoiceLayoutModel";
export { DictationRun } from "./helpers/dictation";
export type { DictationOptions, DictationPhase, DictationResult, DictationSettings } from "./helpers/dictation";
export { VoiceCaptureError, type VoiceCaptureFailure } from "./helpers/capture-error";
export { resolveVoiceControl } from "./helpers/voice-control";
export type { VoiceControlOptions, VoiceControlOutcome } from "./helpers/voice-control";
export { VoiceControlError, type VoiceControlResolution } from "./transport/voice.client";
export { DcfHarnessVoicePanelComponent } from "./components/panel/panel.component";
