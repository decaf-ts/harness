import { reflectComponentType } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { setActivePlugins, workspaceComposerMicEntry } from "@decaf-ts/harness-core/ui/common";
import { HarnessLayoutModel } from "@decaf-ts/harness-core/ui/slots";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import { VoicePlugin } from "./shell";

afterEach(() => {
  setActivePlugins(null);
  vi.unstubAllGlobals();
});

it("takes the microphone seat of the composer while the plugin is on", async () => {
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideHarnessPlugins([new VoicePlugin(), new WorkspacesPlugin()])],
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
