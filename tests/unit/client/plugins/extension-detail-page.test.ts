// SAA-3552: `/extensions/:extensionId` must resolve a plugin package name
// before the README/contributions/info panel is mounted.
//
// The plain ts-jest harness config has no ngtsc transform, so a decorated
// component cannot be JIT-rendered. `ExtensionDetailPage` has no template
// behaviour of its own beyond the `@if (name())` gate, so the resolution logic
// is exercised by constructing the real class inside a plain injector (with a
// minimal effect scheduler) and the template contract is pinned from source.
// The for-angular root barrel registers itself against a browser global the
// node harness does not boot; the page only needs the translate pipe token.
jest.mock("@decaf-ts/for-angular", () => ({
  DecafTranslatePipe: class DecafTranslatePipeStub {},
}));

import "@angular/compiler";
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Injector,
  runInInjectionContext,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵEffectScheduler as EffectScheduler,
  ɵSIGNAL as SIGNAL,
} from "@angular/core";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import type { HarnessPluginStatus } from "../../../../src/client/app/services/harness-api.client";
import { ExtensionDetailPage } from "../../../../src/client/app/pages/plugins/surfaces.page";

const HARNESS_ROOT = resolve(__dirname, "../../../../");

class TestEffectScheduler {
  private readonly dirty = new Set<{ dirty: boolean; run(): void }>();

  add(handle: { dirty: boolean; run(): void }): void {
    this.schedule(handle);
  }

  schedule(handle: { dirty: boolean; run(): void }): void {
    if (handle.dirty) this.dirty.add(handle);
  }

  remove(handle: { dirty: boolean; run(): void }): void {
    this.dirty.delete(handle);
  }

  flush(): void {
    let guard = 0;
    while (this.dirty.size > 0 && guard < 20) {
      const handles = [...this.dirty];
      this.dirty.clear();
      for (const handle of handles) handle.run();
      guard += 1;
    }
  }
}

function plugin(name: string): HarnessPluginStatus {
  return {
    name,
    version: "0.1.0",
    directory: `/plugins/${name}`,
    bundles: ["base", "web-app"],
    enabled: true,
    error: null,
  } as HarnessPluginStatus;
}

function createPage(plugins: () => Promise<HarnessPluginStatus[]>) {
  const api = { plugins: jest.fn(plugins) };
  const scheduler = new TestEffectScheduler();
  const injector = Injector.create({
    providers: [
      { provide: HarnessApiClient, useValue: api },
      {
        provide: ChangeDetectionScheduler,
        useValue: { notify: () => undefined },
      },
      { provide: EffectScheduler, useValue: scheduler },
    ],
  });
  const page = runInInjectionContext(
    injector,
    () => new ExtensionDetailPage(),
  );
  return { page, api, scheduler };
}

function setExtensionId(page: ExtensionDetailPage, id: string): void {
  const inputSignal = page.extensionId as unknown as Record<symbol, any>;
  const node = inputSignal[SIGNAL];
  node.applyValueToInputSignal(node, id);
}

function tick(): Promise<void> {
  return new Promise((done) => setTimeout(done, 0));
}

describe("ExtensionDetailPage", () => {
  it("waits for resolution and falls back to the route id meanwhile", async () => {
    let release!: (plugins: HarnessPluginStatus[]) => void;
    const gate = new Promise<HarnessPluginStatus[]>((resolveGate) => {
      release = resolveGate;
    });
    const { page, scheduler, api } = createPage(() => gate);

    setExtensionId(page, "board");
    scheduler.flush();
    await tick();

    expect(api.plugins).toHaveBeenCalledTimes(1);
    expect(page.name()).toBe("");
    expect(page.resolved()).toBe("board");

    release([plugin("@decaf-ts/harness-board")]);
    await tick();

    expect(page.name()).toBe("@decaf-ts/harness-board");
    expect(page.resolved()).toBe("@decaf-ts/harness-board");
  });

  it("resolves the short id `board` to the scoped harness-board package", async () => {
    const { page, scheduler } = createPage(async () => [
      plugin("@decaf-ts/harness-files"),
      plugin("@decaf-ts/harness-board"),
    ]);

    setExtensionId(page, "board");
    scheduler.flush();
    await tick();

    expect(page.name()).toBe("@decaf-ts/harness-board");
    expect(page.resolved()).toBe("@decaf-ts/harness-board");
  });

  it("resolves a package-style route id to its exact installed name", async () => {
    const { page, scheduler } = createPage(async () => [
      plugin("@decaf-ts/harness-board"),
    ]);

    setExtensionId(page, "@decaf-ts/harness-board");
    scheduler.flush();
    await tick();

    expect(page.name()).toBe("@decaf-ts/harness-board");
  });

  it("keeps the raw id when no installed plugin matches", async () => {
    const { page, scheduler } = createPage(async () => [
      plugin("@decaf-ts/harness-board"),
    ]);

    setExtensionId(page, "missing-plugin");
    scheduler.flush();
    await tick();

    expect(page.name()).toBe("missing-plugin");
    expect(page.resolved()).toBe("missing-plugin");
  });

  it("keeps the raw id when the plugin list request fails", async () => {
    const { page, scheduler } = createPage(async () => {
      throw new Error("network down");
    });

    setExtensionId(page, "board");
    scheduler.flush();
    await tick();

    expect(page.name()).toBe("board");
    expect(page.resolved()).toBe("board");
  });

  it("does not request plugins for an empty id", async () => {
    const { page, scheduler, api } = createPage(async () => []);

    scheduler.flush();
    await tick();

    expect(api.plugins).not.toHaveBeenCalled();
    expect(page.name()).toBe("");
  });

  it("gates the detail panel behind resolution in the template", () => {
    const source = readFileSync(
      resolve(
        HARNESS_ROOT,
        "src/client/app/pages/plugins/surfaces.page.ts",
      ),
      "utf8",
    );
    const template = source.replace(/\s+/g, " ");

    expect(template).toContain("@if (name())");
    expect(template).toContain(
      '<ngx-harness-plugin-detail [pluginName]="resolved()" />',
    );
    expect(template).toContain("harness.plugins.detail.loading");
    expect(template).toContain(
      '<p role="status">{{ "harness.plugins.detail.loading" | translate }}</p>',
    );
  });
});
