/**
 * @module app/components/shell-menu-footer.spec
 * @summary The plugin actions on the line of Log out.
 */
import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { NgxMenuService } from "@decaf-ts/for-angular";
import { registerMenuFooterAction } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessAuthService } from "@decaf-ts/harness-core/ui/shell";
import { provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ShellMenuFooterComponent } from "./shell-menu-footer.component";

let remove: (() => void) | undefined;

afterEach(() => {
  remove?.();
  remove = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const register = () =>
  (remove = registerMenuFooterAction({ id: "x", labelKey: "x.title", icon: "ti-device-mobile", order: 10, route: "/settings/x" }));

function draw(collapsed = false) {
  TestBed.configureTestingModule({
    imports: [ShellMenuFooterComponent],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: DcfHarnessAuthService, useValue: { signedIn: signal(true) } },
    ],
  });
  TestBed.inject(NgxMenuService).collapsed.set(collapsed);
  const fixture = TestBed.createComponent(ShellMenuFooterComponent);
  fixture.detectChanges();
  const root: HTMLElement = fixture.nativeElement;
  return {
    action: root.querySelector<HTMLElement>('[data-testid="shell-menu-footer-action-x"]'),
    logout: root.querySelector<HTMLElement>('[data-testid="shell-menu-footer-logout"]')!,
  };
}

/** Whether `first` comes before `second` in the document, which is also the focus order. */
const before = (first: Node, second: Node) => !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("ShellMenuFooterComponent plugin actions", () => {
  it("draws the actions at the right of Log out and opens their page", () => {
    register();
    const { action, logout } = draw();
    expect(action!.parentElement).toBe(logout.parentElement);
    expect(before(logout, action!)).toBe(true);
    const open = vi.spyOn(TestBed.inject(Router), "navigateByUrl").mockResolvedValue(true);
    (action!.querySelector("button") ?? action!).click();
    expect(open).toHaveBeenCalledWith("/settings/x");
  });

  it("without the plugin there is no action", () => {
    expect(draw().action).toBeNull();
  });

  it("in the rail they stand above Log out", () => {
    register();
    const { action, logout } = draw(true);
    expect(before(action!, logout)).toBe(true);
    expect(action!.parentElement!.className).toContain("flex-col");
  });
});
