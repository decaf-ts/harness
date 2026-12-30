/**
 * @module harness-voice/ui/panels
 * @description What the voice plugin adds to the application, declared with `@panel`.
 * @summary One seat: the microphone of the composer, `chat-region.composer.microphone`. Nothing
 * here may import a component: `components` holds its loader.
 */
import { panel } from "@decaf-ts/ui-decorators/plugin";

/** The microphone of the composer, in place of the disabled one. */
@panel({
  id: "voice.mic",
  pluginId: "voice",
  slot: "chat-region.composer.microphone",
  title: "voice.mic.panel",
  component: "DcfHarnessVoiceMicButtonComponent",
  props: { hostInputs: ["sessionId", "apiBaseUrl", "apiToken", "focused"] },
})
export class VoiceMicPanel {
  static readonly components = {
    DcfHarnessVoiceMicButtonComponent: () =>
      import("./components/mic-button/mic-button.component").then((m) => m.DcfHarnessVoiceMicButtonComponent),
  };
}
