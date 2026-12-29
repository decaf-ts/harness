import { reflectComponentType } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideHarnessPlugins } from "@decaf-ts/harness-core/ui/shell";
import { WorkspacesPlugin } from "@decaf-ts/harness-workspaces/ui/shell";
import { setActivePlugins } from "@decaf-ts/harness-core/ui/common";
import { workspaceTopbarEntries } from "@decaf-ts/harness-workspaces/ui";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, expect, it, vi } from "vitest";
import { OpenInAppPlugin } from "./shell";

afterEach(() => {
  setActivePlugins(null);
  vi.unstubAllGlobals();
});

it("takes its place in the top bar while it is on", async () => {
  TestBed.configureTestingModule({
    providers: [provideTranslateService(), provideHarnessPlugins([new OpenInAppPlugin(), new WorkspacesPlugin()], true)],
  });
  setActivePlugins(["workspaces"]);
  TestBed.tick();
  expect(workspaceTopbarEntries()).toEqual([]);
  setActivePlugins(["workspaces", "open-in-app"]);
  TestBed.tick();
  const entry = workspaceTopbarEntries().find(({ id }) => id === "open-in-app.action")!;
  expect(entry).toMatchObject({ id: "open-in-app.action", order: 100 });
  expect(entry.hostInputs).toEqual(["workspaceId", "workspacePath", "defaultEditor", "apiBaseUrl", "apiToken"]);
  const type = reflectComponentType((await entry.loadComponent!())!);
  expect(type?.selector).toBe("ngx-decaf-harness-open-in-app-button");
  // Setting an input the component does not have is an error.
  expect(type?.inputs.map(({ templateName }) => templateName)).toEqual(
    expect.arrayContaining([...entry.hostInputs!])
  );
  setActivePlugins(["workspaces"]);
  TestBed.tick();
  expect(workspaceTopbarEntries()).toEqual([]);
  setActivePlugins(["workspaces", "open-in-app"]);
  TestBed.tick();
  expect(workspaceTopbarEntries().map(({ id }) => id)).toEqual(["open-in-app.action"]);
});
