import { reflectComponentType } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { setActivePlugins, workspaceTopbarEntries } from "@harness/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import { OpenWithPlugin } from "./shell";

afterEach(() => {
  setActivePlugins(null);
  vi.unstubAllGlobals();
});

it("takes its place in the top bar while it is on", async () => {
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideHarnessPlugins([new OpenWithPlugin(), new WorkspacesPlugin()])],
  });
  setActivePlugins(["workspaces"]);
  TestBed.tick();
  expect(workspaceTopbarEntries()).toEqual([]);
  setActivePlugins(["workspaces", "open-with"]);
  TestBed.tick();
  const entry = workspaceTopbarEntries().find(({ id }) => id === "open-with.action")!;
  expect(entry).toMatchObject({ id: "open-with.action", order: 100 });
  expect(entry.hostInputs).toEqual(["workspaceId", "workspacePath", "defaultEditor", "apiBaseUrl", "apiToken"]);
  const type = reflectComponentType((await entry.loadComponent!())!);
  expect(type?.selector).toBe("ngx-decaf-harness-open-with-button");
  // Setting an input the component does not have is an error.
  expect(type?.inputs.map(({ templateName }) => templateName)).toEqual(
    expect.arrayContaining([...entry.hostInputs!])
  );
  setActivePlugins(["workspaces"]);
  TestBed.tick();
  expect(workspaceTopbarEntries()).toEqual([]);
  setActivePlugins(["workspaces", "open-with"]);
  TestBed.tick();
  expect(workspaceTopbarEntries().map(({ id }) => id)).toEqual(["open-with.action"]);
});
