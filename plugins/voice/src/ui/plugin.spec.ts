import { reflectComponentType } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import {
  HARNESS_SHORTCUTS,
  setActivePlugins,
  workspaceComposerMicEntry,
  type HarnessShortcutDefinition,
  type HarnessShortcuts,
} from "@decaf-ts/harness-core/ui/common";
import { HarnessLayoutModel } from "@decaf-ts/harness-core/ui/slots";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoicePlugin } from "./shell";
import { VOICE_SETTINGS_TRANSPORT, type VoiceSettingsTransport } from "./transport/voice.client";

afterEach(() => {
  setActivePlugins(null);
  vi.unstubAllGlobals();
});

it("takes the microphone seat of the composer while the plugin is on", async () => {
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideHarnessPlugins([new VoicePlugin(), new WorkspacesPlugin()], true)],
  });
  setActivePlugins(["workspaces"]);
  TestBed.tick();
  expect(workspaceComposerMicEntry()).toBeNull();
  setActivePlugins(["workspaces", "voice"]);
  TestBed.tick();
  const entry = workspaceComposerMicEntry()!;
  expect(entry).toMatchObject({ id: "voice.mic", pluginId: "voice" });
  expect(entry.hostInputs).toEqual(["sessionId", "apiBaseUrl", "apiToken", "focused"]);
  const type = reflectComponentType((await entry.loadComponent!())!);
  expect(type?.selector).toBe("ngx-decaf-harness-voice-mic-button");
  // Setting an input the component does not have is an error.
  expect(type?.inputs.map(({ templateName }) => templateName)).toEqual(
    expect.arrayContaining([...entry.hostInputs!])
  );
  setActivePlugins(["workspaces"]);
  TestBed.tick();
  expect(workspaceComposerMicEntry()).toBeNull();
});

it("gives the settings a layout, and no model form", async () => {
  const plugin = new VoicePlugin();
  expect(plugin.settings).toBeUndefined();
  expect((await plugin.layout!()).prototype).toBeInstanceOf(HarnessLayoutModel);
});

describe("VoicePlugin shortcuts", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it("shows the dictation key of the voice setting in the registry", async () => {
    const registered: HarnessShortcutDefinition[] = [];
    const dispose = vi.fn();
    const shortcuts = {
      register: vi.fn((entry: HarnessShortcutDefinition) => {
        registered.push(entry);
        return dispose;
      }),
    } as unknown as HarnessShortcuts;
    const transport = {
      settings: vi.fn(async () => ({ shortcut: "F9" })),
      status: vi.fn(async () => ({ enabled: true })),
    } as unknown as VoiceSettingsTransport;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideHarnessPlugins([new VoicePlugin()], true),
        { provide: HARNESS_SHORTCUTS, useValue: shortcuts },
        { provide: VOICE_SETTINGS_TRANSPORT, useValue: transport },
      ],
    });
    setActivePlugins(["voice"]);
    TestBed.tick();
    await vi.waitFor(() => expect(registered.at(-1)?.keys).toEqual(["F9"]));
    expect(registered.at(-1)).toMatchObject({
      id: "voice.dictate",
      fixed: [{ code: "F9", modifiers: [] }],
    });
    expect(registered[0]?.keys).toEqual(["F8"]);
    setActivePlugins([]);
    TestBed.tick();
    expect(dispose).toHaveBeenCalled();
  });
});
