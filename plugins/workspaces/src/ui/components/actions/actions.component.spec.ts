/**
 * @module harness-workspaces/ui/components/actions
 * @description Coverage for the sidebar actions area: the order and accessible names of the
 * actions in the icons row, the labelled list and the collapsed rail; the overflow of the
 * actions past {@link MAX_INLINE_ACTIONS}; route and handler actions; and the shortcut keys of a
 * list row.
 */
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { TranslateModule } from "@ngx-translate/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HarnessPreferencesService } from "@decaf-ts/harness-core/ui/common";
import type { IMenuAction } from "./actions.registry";
import { HARNESS_SHORTCUT_KEYS, menuActions, registerMenuAction } from "./actions.registry";
import { DcfHarnessWorkspacesActionsComponent } from "./actions.component";

type SidebarActions = "icons" | "list";

describe("ShellMenuActionsComponent", () => {
  const workspace = signal({ sidebarActions: "icons" as SidebarActions });
  const disposers: (() => void)[] = [];

  const register = (entry: IMenuAction): void => {
    disposers.push(registerMenuAction(entry));
  };

  const mount = (collapsed = false) => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesActionsComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: HarnessPreferencesService, useValue: { workspace } },
        {
          provide: HARNESS_SHORTCUT_KEYS,
          useValue: (commandId: string) => (commandId === "sessions.search" ? ["ctrl", "k"] : []),
        },
      ],
    });
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesActionsComponent);
    fixture.componentRef.setInput("collapsed", collapsed);
    fixture.detectChanges();
    return fixture;
  };

  const testId = (root: HTMLElement, id: string): HTMLElement | null =>
    root.querySelector(`[data-testid="${id}"]`);

  const click = (fixture: { detectChanges(): void; nativeElement: unknown }, id: string): void => {
    const host = testId(fixture.nativeElement as HTMLElement, id);
    expect(host, `missing ${id}`).not.toBeNull();
    host!.querySelector("button")!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    workspace.set({ sidebarActions: "icons" });
  });

  afterEach(() => {
    for (const dispose of disposers.splice(0).reverse()) dispose();
    TestBed.resetTestingModule();
  });

  it("draws the actions in the order of order, in icons, in a list and in the rail, with their test ids and accessible names", () => {
    register({ id: "search", labelKey: "harness.sessionsList.search.sessions.aria", icon: "ti-search", order: 3 });
    register({ id: "refresh", labelKey: "harness.sessionsList.actions.refresh.aria", icon: "ti-refresh", order: 1 });
    register({ id: "new-session", labelKey: "harness.workspace.sidebar.newSession", icon: "ti-message-circle-plus", order: 2 });
    const ids = ["home", "refresh", "new-session", "search"];
    const labels = {
      home: "menu.home",
      refresh: "harness.sessionsList.actions.refresh.aria",
      "new-session": "harness.workspace.sidebar.newSession",
      search: "harness.sessionsList.search.sessions.aria",
    } as const;

    const fixture = mount();
    const root = fixture.nativeElement as HTMLElement;

    expect(menuActions().map((action) => action.id)).toEqual(ids);
    expect(
      [...root.querySelectorAll<HTMLElement>('ngx-decaf-button[data-testid^="shell-menu-action-"]')].map(
        (button) => button.getAttribute("data-testid")
      )
    ).toEqual(ids.map((id) => `shell-menu-action-${id}`));
    for (const id of ids) {
      const host = testId(root, `shell-menu-action-${id}`)!;
      expect(host.querySelector("button")!.getAttribute("aria-label"), id).toBe(labels[id as keyof typeof labels]);
    }
    expect(testId(root, "shell-menu-actions-overflow")).toBeNull();

    workspace.set({ sidebarActions: "list" });
    fixture.detectChanges();
    expect(
      [...root.querySelectorAll<HTMLElement>('ngx-decaf-button[data-testid^="shell-menu-action-row-"]')].map(
        (row) => row.getAttribute("data-testid")
      )
    ).toEqual(ids.map((id) => `shell-menu-action-row-${id}`));
    for (const id of ids) {
      const row = testId(root, `shell-menu-action-row-${id}`)!;
      expect(row.textContent, id).toContain(labels[id as keyof typeof labels]);
    }
    expect(testId(root, "shell-menu-actions-overflow")).toBeNull();

    // The collapsed rail falls back to the icon buttons, even in list mode.
    fixture.componentRef.setInput("collapsed", true);
    fixture.detectChanges();
    expect(
      [...root.querySelectorAll<HTMLElement>('ngx-decaf-button[data-testid^="shell-menu-action-"]')].map(
        (button) => button.getAttribute("data-testid")
      )
    ).toEqual(ids.map((id) => `shell-menu-action-${id}`));
    for (const id of ids) {
      const host = testId(root, `shell-menu-action-${id}`)!;
      expect(host.querySelector("button")!.getAttribute("aria-label"), id).toBe(labels[id as keyof typeof labels]);
    }
  });

  it("puts the fifth action in the overflow menu, and runs it from there", () => {
    const archived = vi.fn();
    for (const [index, id] of ["search", "refresh", "new-session"].entries()) {
      register({ id, labelKey: `menu.${id}`, icon: "ti-dots", order: index + 1 });
    }
    register({ id: "archive", labelKey: "menu.archive", icon: "ti-archive", order: 4, handler: archived });
    const fixture = mount();
    const root = fixture.nativeElement as HTMLElement;

    const inline = [...root.querySelectorAll<HTMLElement>('ngx-decaf-button[data-testid^="shell-menu-action-"]')].map(
      (button) => button.getAttribute("data-testid")
    );
    expect(inline).toEqual([
      "shell-menu-action-home",
      "shell-menu-action-search",
      "shell-menu-action-refresh",
      "shell-menu-action-new-session",
    ]);
    expect(testId(root, "shell-menu-action-archive")).toBeNull();

    click(fixture, "shell-menu-actions-overflow");
    const items = [...root.querySelectorAll<HTMLElement>('[data-testid^="shell-menu-action-overflow-"]')].map((item) =>
      item.getAttribute("data-testid")
    );
    expect(items).toEqual(["shell-menu-action-overflow-archive"]);

    click(fixture, "shell-menu-action-overflow-archive");
    expect(archived).toHaveBeenCalledTimes(1);
  });

  it("navigates for a route action and runs the handler of a handler action", () => {
    const handler = vi.fn();
    register({ id: "go", labelKey: "menu.go", icon: "ti-arrow-right", order: 1, route: "/workspace/w1" });
    register({ id: "run", labelKey: "menu.run", icon: "ti-player-play", order: 2, handler });
    const fixture = mount();
    const navigate = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);

    click(fixture, "shell-menu-action-go");
    expect(navigate).toHaveBeenCalledWith("/workspace/w1");
    expect(handler).not.toHaveBeenCalled();

    click(fixture, "shell-menu-action-run");
    expect(handler).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("shows the bound shortcut keys at the end of the list row", () => {
    register({
      id: "search",
      labelKey: "harness.sessionsList.search.sessions.aria",
      icon: "ti-search",
      order: 1,
      shortcut: "sessions.search",
    });
    workspace.set({ sidebarActions: "list" });
    const fixture = mount();
    const root = fixture.nativeElement as HTMLElement;
    const row = testId(root, "shell-menu-action-row-search")!;
    const text = (row.textContent ?? "").replace(/\s+/g, " ").trim();

    expect(text).toContain("harness.sessionsList.search.sessions.aria");
    expect(text.endsWith("ctrl+k")).toBe(true);
    expect(text.indexOf("ctrl+k")).toBeGreaterThan(text.indexOf("harness.sessionsList.search.sessions.aria"));
  });
  describe("DcfHarnessWorkspacesActionsComponent", () => {
    it("draws the same actions in icons, in a list and in the rail", () => {
      register({ id: "search", labelKey: "harness.sessionsList.search.sessions.aria", icon: "ti-search", order: 1 });
      register({ id: "refresh", labelKey: "harness.sessionsList.actions.refresh.aria", icon: "ti-refresh", order: 2 });
      register({
        id: "new-session",
        labelKey: "harness.workspace.sidebar.newSession",
        icon: "ti-message-circle-plus",
        order: 3,
      });
      const expected = menuActions().map((action) => action.id);
      expect(expected).toEqual(["home", "search", "refresh", "new-session"]);
      const fixture = mount();
      const root = fixture.nativeElement as HTMLElement;
      const icons = (): string[] =>
        [...root.querySelectorAll<HTMLElement>('ngx-decaf-button[data-testid^="shell-menu-action-"]')]
          .filter((host) => !host.getAttribute("data-testid")!.startsWith("shell-menu-action-row-"))
          .map((host) => host.getAttribute("data-testid")!.replace("shell-menu-action-", ""));
      const rows = (): string[] =>
        [...root.querySelectorAll<HTMLElement>('ngx-decaf-button[data-testid^="shell-menu-action-row-"]')].map((host) =>
          host.getAttribute("data-testid")!.replace("shell-menu-action-row-", "")
        );

      expect(icons()).toEqual(expected);
      workspace.set({ sidebarActions: "list" });
      fixture.detectChanges();
      expect(rows()).toEqual(expected);
      fixture.componentRef.setInput("collapsed", true);
      fixture.detectChanges();
      expect(icons()).toEqual(expected);
    });
  });
});
