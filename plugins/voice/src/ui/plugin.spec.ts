import { reflectComponentType } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { setActivePlugins, workspaceComposerMicEntry } from "@harness/ui";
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
  expect(entry.hostInputs).toEqual(["sessionId", "apiBaseUrl", "apiToken"]);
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

it("saves the seconds as a number, a blank one left out and a cleared select as its default", async () => {
  const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response("{}"));
  vi.stubGlobal("fetch", request);
  const plugin = new VoicePlugin();
  for (const seconds of ["12", ""]) {
    await plugin.saveSettings(
      { baseUrl: "http://x" },
      { id: "voice", enabled: true, maxRecordingSeconds: seconds }
    );
  }
  await plugin.saveSettings({ baseUrl: "http://x" }, { backend: null, language: null, maxRecordingSeconds: null });
  expect(request.mock.calls.map(([url, { method, body }]) => [method, url, JSON.parse(body as string)])).toEqual([
    ["PUT", "http://x/voice/settings", { id: "voice", enabled: true, maxRecordingSeconds: 12 }],
    ["PUT", "http://x/voice/settings", { id: "voice", enabled: true }],
    ["PUT", "http://x/voice/settings", { backend: "native", language: "auto" }],
  ]);
});
