import { describe, expect, it } from "vitest";
import "reflect-metadata";
import { VoiceSettingsController } from "../../src/backend/http/VoiceSettingsController.js";
import { voiceBundle } from "../../src/backend/bundle.js";
import { VoiceSettings } from "../../src/shared/models/VoiceSettings.js";

describe("voice bundle", () => {
  it("keeps the settings model and its routes registered while the plugin is off", () => {
    const registered: Array<{ value: unknown; options?: unknown }> = [];
    const kept: unknown[] = [];
    const register = (value: unknown, options?: unknown) => {
      registered.push({ value, options });
      const dispose = () => undefined;
      kept.push(dispose);
      return dispose;
    };
    voiceBundle.registerAlways!({
      registerModel: register,
      registerController: register,
      effect: (dispose: unknown) => kept.push(dispose),
    } as never);
    expect(registered).toEqual([
      { value: VoiceSettings, options: { always: true } },
      { value: VoiceSettingsController, options: { always: true } },
    ]);
  });
});
