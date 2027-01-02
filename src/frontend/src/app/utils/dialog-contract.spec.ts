/**
 * @module app/utils/dialog-contract.spec
 * @summary Contract of the library dialog (`ngx-decaf-dialog`) as the harness binds it: stacked
 * windows, a library confirmation over a window, one `closeEvent` per user exit, the size reset on
 * reopen and the header labels of the application catalogues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Component, ElementRef, signal } from "@angular/core";
import type { WritableSignal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";

import { DcfDialogComponent, DcfDialogSectionComponent, NgxMediaService } from "@decaf-ts/for-angular";
import { en, pt } from "@harness/testing/catalogs";

type PopoverElement = { showPopover?: () => void };

let mediaDark: WritableSignal<boolean>;
let showPopover: ReturnType<typeof vi.fn>;
const fixtures: ComponentFixture<unknown>[] = [];

/** Two sibling dialogs; the one opened last is the topmost. */
@Component({
  imports: [DcfDialogComponent],
  template: `
    <ngx-decaf-dialog data-testid="first" title="First" [(open)]="first" (closeEvent)="closed.push('first')">
      <button type="button" data-testid="inner">inner</button>
    </ngx-decaf-dialog>
    <ngx-decaf-dialog data-testid="second" title="Second" [(open)]="second" (closeEvent)="closed.push('second')">
      <p>Second body</p>
    </ngx-decaf-dialog>
  `,
})
class StackHostComponent {
  readonly first = signal(false);
  readonly second = signal(false);
  readonly closed: string[] = [];
}

/** One dialog with the fullscreen toggle and the resize handle. */
@Component({
  imports: [DcfDialogComponent, DcfDialogSectionComponent],
  template: `
    <ngx-decaf-dialog
      [(open)]="open"
      title="Title"
      [fullscreenToggle]="true"
      [resizable]="true"
      (closeEvent)="closed.push(1)"
    >
      <ngx-decaf-dialog-section>Body</ngx-decaf-dialog-section>
      <div dcfDialogFooter><button type="button">Done</button></div>
    </ngx-decaf-dialog>
  `,
})
class DialogHostComponent {
  readonly open = signal(true);
  readonly closed: number[] = [];
}

describe("the library dialog as the harness binds it", () => {
  beforeEach(() => {
    mediaDark = signal(false);
    // jsdom has no Popover API and no layout.
    showPopover = vi.fn();
    (HTMLElement.prototype as PopoverElement).showPopover = showPopover as unknown as () => void;
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: mediaDark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setTranslation("pt", pt);
    translate.use("en");
  });

  afterEach(() => {
    for (const fixture of fixtures.splice(0)) {
      if (!fixture.componentRef.hostView.destroyed) fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
    }
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as PopoverElement).showPopover;
  });

  function render<T>(type: new () => T): ComponentFixture<T> {
    const fixture = TestBed.createComponent(type);
    fixtures.push(fixture);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return fixture;
  }

  function mount(inputs: Record<string, unknown> = {}): { fixture: ComponentFixture<DcfDialogComponent>; closed: () => number } {
    const fixture = TestBed.createComponent(DcfDialogComponent);
    fixtures.push(fixture);
    document.body.appendChild(fixture.nativeElement);
    let count = 0;
    fixture.componentInstance.closeEvent.subscribe(() => count++);
    for (const [key, value] of Object.entries({ open: true, title: "Title", ...inputs })) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
    return { fixture, closed: () => count };
  }

  function byTestId<T extends HTMLElement = HTMLElement>(fixture: ComponentFixture<unknown>, testId: string): T | null {
    return (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);
  }

  function dialogOf(fixture: ComponentFixture<unknown>, scope = ""): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(`${scope} [role="dialog"]`);
  }

  function overlayOf(fixture: ComponentFixture<unknown>): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>("[popover]")!;
  }

  function innerButton(fixture: ComponentFixture<unknown>, testId: string): HTMLButtonElement {
    return byTestId(fixture, testId)!.querySelector("button")!;
  }

  function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.activeElement!): KeyboardEvent {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  function rect(width: number, height: number): DOMRect {
    return { width, height } as DOMRect;
  }

  /** Gives the dialog and the overlay the layout jsdom does not compute. */
  function layout(fixture: ComponentFixture<unknown>, { dialog = rect(500, 400), overlay = rect(1032, 732) } = {}): void {
    const mask = overlayOf(fixture);
    vi.spyOn(dialogOf(fixture)!, "getBoundingClientRect").mockReturnValue(dialog);
    Object.defineProperty(mask, "clientWidth", { configurable: true, value: overlay.width });
    Object.defineProperty(mask, "clientHeight", { configurable: true, value: overlay.height });
    mask.style.padding = "16px";
  }

  function pointer(fixture: ComponentFixture<unknown>, type: string, x = 0, y = 0, init: PointerEventInit = {}): void {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, ...init });
    Object.defineProperty(event, "pointerId", { value: init.pointerId ?? 1 });
    byTestId(fixture, "dialog-resize-handle")!.dispatchEvent(event);
    fixture.detectChanges();
  }

  function drag(fixture: ComponentFixture<unknown>, dx: number, dy: number): void {
    pointer(fixture, "pointerdown", 10, 10);
    pointer(fixture, "pointermove", 10 + dx, 10 + dy);
    pointer(fixture, "pointerup", 10 + dx, 10 + dy);
  }

  it("closes only the dialog opened last on Escape", () => {
    const fixture = render(StackHostComponent);
    // Opened in reverse DOM order, so the order of opening decides and not the order in the page.
    fixture.componentInstance.second.set(true);
    fixture.detectChanges();
    fixture.componentInstance.first.set(true);
    fixture.detectChanges();
    press("Escape");
    fixture.detectChanges();
    expect(fixture.componentInstance.first()).toBe(false);
    expect(fixture.componentInstance.second()).toBe(true);
    press("Escape");
    fixture.detectChanges();
    expect(fixture.componentInstance.second()).toBe(false);
    expect(fixture.componentInstance.closed).toEqual(["first", "second"]);
  });

  it("leaves Escape and Tab to an ion-modal presented over the dialog", () => {
    const { fixture, closed } = mount();
    const question = document.body.appendChild(document.createElement("ion-modal"));
    const questionButton = question.appendChild(document.createElement("button"));
    questionButton.textContent = "Confirm";
    question.dispatchEvent(new CustomEvent("ionModalWillPresent", { bubbles: true }));
    expect(question.getAttribute("popover")).toBe("manual");

    questionButton.focus();
    expect(press("Tab", {}, questionButton).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(questionButton);
    press("Escape", {}, questionButton);
    expect(closed()).toBe(0);
    expect(fixture.componentInstance.open()).toBe(true);

    question.dispatchEvent(new CustomEvent("ionModalDidDismiss", { bubbles: true }));
    press("Escape");
    expect(closed()).toBe(1);
    expect(fixture.componentInstance.open()).toBe(false);
    question.remove();
  });

  it("emits closeEvent once for the close button, Escape and the mask", () => {
    const gestures: Array<[string, (fixture: ComponentFixture<DcfDialogComponent>) => void]> = [
      ["the close button", (fixture) => innerButton(fixture, "dialog-close").click()],
      ["Escape", () => void press("Escape", {}, document)],
      ["the mask", (fixture) => overlayOf(fixture).click()],
    ];
    for (const [name, act] of gestures) {
      const { fixture, closed } = mount();
      act(fixture);
      act(fixture);
      fixture.detectChanges();
      expect(fixture.componentInstance.open(), name).toBe(false);
      expect(closed(), name).toBe(1);
      expect(dialogOf(fixture), name).toBeNull();
      fixture.destroy();
      (fixture.nativeElement as HTMLElement).remove();
    }
  });

  it("resets fullscreen and the dragged size when the dialog closes and opens again", () => {
    const fixture = render(DialogHostComponent);
    layout(fixture);
    drag(fixture, 100, 50);
    expect(dialogOf(fixture)!.style.width).toBe("600px");
    innerButton(fixture, "dialog-fullscreen").click();
    fixture.detectChanges();
    press("Escape");
    fixture.detectChanges();
    fixture.componentInstance.open.set(false);
    fixture.detectChanges();
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(innerButton(fixture, "dialog-fullscreen").getAttribute("aria-pressed")).toBe("false");
    expect(dialogOf(fixture)!.style.width).toBe("");
    expect(dialogOf(fixture)!.style.height).toBe("");
    expect(dialogOf(fixture)!.hasAttribute("data-resizing")).toBe(false);
  });

  it("labels the header buttons with the app texts in English and Portuguese", async () => {
    const { fixture } = mount({ fullscreenToggle: true, resizable: true });
    const translate = TestBed.inject(TranslateService);
    fixture.detectChanges();
    expect(innerButton(fixture, "dialog-close").getAttribute("aria-label")).toBe("Close");
    expect(innerButton(fixture, "dialog-fullscreen").getAttribute("aria-label")).toBe("Expand to full screen");
    expect(byTestId(fixture, "dialog-resize-handle")!.getAttribute("aria-label")).toBe("Resize dialog");
    innerButton(fixture, "dialog-fullscreen").click();
    fixture.detectChanges();
    expect(innerButton(fixture, "dialog-fullscreen").getAttribute("aria-label")).toBe("Exit full screen");

    translate.use("pt");
    await fixture.whenStable();
    fixture.detectChanges();
    expect(innerButton(fixture, "dialog-close").getAttribute("aria-label")).toBe("Fechar");
    expect(innerButton(fixture, "dialog-fullscreen").getAttribute("aria-label")).toBe("Sair da tela cheia");
    innerButton(fixture, "dialog-fullscreen").click();
    fixture.detectChanges();
    expect(innerButton(fixture, "dialog-fullscreen").getAttribute("aria-label")).toBe("Expandir para tela cheia");
    expect(byTestId(fixture, "dialog-resize-handle")!.getAttribute("aria-label")).toBe("Redimensionar janela");
  });
});
