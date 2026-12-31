import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import en from "../../i18n/en.json";
import { DcfHarnessGitCommentBoxComponent } from "./comment-box.component";

describe("DcfHarnessGitCommentBoxComponent", () => {
  let fixture: ComponentFixture<DcfHarnessGitCommentBoxComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const one = (testid: string) => root().querySelector<HTMLElement>(`[data-testid="${testid}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitCommentBoxComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  function mount(inputs: Record<string, unknown> = {}): void {
    fixture = TestBed.createComponent(DcfHarnessGitCommentBoxComponent);
    fixture.componentRef.setInput("line", 13);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  }

  it("[GP-C40] shows Line n, placeholder, pencil and send, sends on Enter and closes on Escape", async () => {
    const sent: string[] = [];
    let closed = 0;
    fixture = TestBed.createComponent(DcfHarnessGitCommentBoxComponent);
    fixture.componentInstance.sendEvent.subscribe((text) => sent.push(text));
    fixture.componentInstance.closeEvent.subscribe(() => (closed += 1));
    fixture.componentRef.setInput("line", 13);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Line 13");
    const field = one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement;
    expect(field.placeholder).toBe("Tell the agent what to change");
    expect(document.activeElement).toBe(field);
    expect(one("git-comment-next")!.querySelector("button")!.hasAttribute("disabled")).toBe(true);
    expect(one("git-comment-send")!.querySelector("button")!.hasAttribute("disabled")).toBe(true);
    field.value = "rename this";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(one("git-comment-next")!.querySelector("button")!.hasAttribute("disabled")).toBe(false);
    expect(one("git-comment-send")!.querySelector("button")!.hasAttribute("disabled")).toBe(false);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true }));
    fixture.detectChanges();
    expect(sent).toEqual([]);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    fixture.detectChanges();
    expect(sent).toEqual(["rename this"]);
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    expect(closed).toBe(1);
    expect((one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement).value).toBe("");
  });

  it("[GP-C41] emits the text with pencil, labels removed lines and blocks send without a chat", () => {
    const added: string[] = [];
    fixture = TestBed.createComponent(DcfHarnessGitCommentBoxComponent);
    fixture.componentInstance.addEvent.subscribe((text) => added.push(text));
    fixture.componentRef.setInput("line", 4);
    fixture.componentRef.setInput("removed", true);
    fixture.componentRef.setInput("sendDisabled", true);
    fixture.detectChanges();
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Line 4 (removed)");
    const field = one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement;
    field.value = "keep this line";
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture.detectChanges();
    expect(one("git-comment-send")!.querySelector("button")!.hasAttribute("disabled")).toBe(true);
    const send = one("git-comment-send")!;
    expect(send.hasAttribute("title")).toBe(false);
    expect(one("git-comment-next")!.hasAttribute("title")).toBe(false);
    send.dispatchEvent(new MouseEvent("mouseenter"));
    fixture.detectChanges();
    expect(send.querySelector(".dcf-tooltip")?.textContent).toBe("No conversation on screen");
    one("git-comment-next")!.click();
    fixture.detectChanges();
    expect(added).toEqual(["keep this line"]);
    mount({ sendDisabled: false });
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Line 13");
  });

  it("[GP-C46] labels a range and a removed range", () => {
    mount({ line: 5, lineEnd: 9 });
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Lines 5–9");
    mount({ line: 5, lineEnd: 5 });
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Line 5");
    mount({ line: 9, lineEnd: 5 });
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Lines 5–9");
    mount({ line: 5, lineEnd: 9, removed: true });
    expect(one("git-comment-label")?.textContent?.trim()).toBe("Lines 5–9 (removed)");
  });

  it("[GP-F1] draws icons the library sprite ships", () => {
    mount({ sendDisabled: false });
    const sprite = readFileSync(
      join(process.cwd(), "../../node_modules/@decaf-ts/for-angular/assets/icons-sprites.svg"),
      "utf8"
    );
    const uses = Array.from(root().querySelectorAll("use"));
    expect(uses.length).toBeGreaterThanOrEqual(2);
    for (const use of uses) {
      const href = use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "";
      const name = /#tabler-(.+)$/.exec(href)?.[1];
      expect(name, href).toBeTruthy();
      expect(sprite.includes(`id="tabler-${name}"`), `missing icon ${name} (${href})`).toBe(true);
    }
  });

  it("[GP-F1] grows with scrollHeight, caps at 168px with a scrollbar and sizes a restored draft", async () => {
    const original = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "scrollHeight");
    let scroll = 48;
    Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => scroll,
    });
    try {
      fixture = TestBed.createComponent(DcfHarnessGitCommentBoxComponent);
      fixture.componentRef.setInput("line", 13);
      fixture.componentRef.setInput("text", "restored draft");
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const field = () => one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement;
      expect(field().style.height).toBe("48px");
      expect(field().style.overflowY).toBe("hidden");
      scroll = 72;
      field().value = "two\nlines";
      field().dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
      fixture.detectChanges();
      expect(field().style.height).toBe("72px");
      expect(field().style.overflowY).toBe("hidden");
      scroll = 300;
      field().value = "many\nlines";
      field().dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
      fixture.detectChanges();
      expect(field().style.height).toBe("168px");
      expect(field().style.overflowY).toBe("auto");
    } finally {
      if (original) Object.defineProperty(HTMLTextAreaElement.prototype, "scrollHeight", original);
    }
  });

  it("[GP-F1] draws its field and buttons with the kit controls", () => {
    mount();
    expect(one("git-comment-text")?.tagName.toLowerCase()).toBe("ngx-decaf-text-area");
    expect(one("git-comment-text")?.querySelector("textarea")).toBeTruthy();
    const field = one("git-comment-text")!.querySelector("textarea") as HTMLTextAreaElement;
    expect(field.rows).toBe(1);
    const row = one("git-comment-box")!.querySelector(":scope > div");
    expect(row?.contains(one("git-comment-text")!)).toBe(true);
    for (const id of ["git-comment-next", "git-comment-send"]) {
      expect(one(id)?.tagName.toLowerCase()).toBe("ngx-decaf-button");
      expect(one(id)?.querySelector("button")).toBeTruthy();
      expect(row?.contains(one(id)!)).toBe(true);
      for (const name of ["inline-flex", "size-6", "shrink-0"]) {
        expect(one(id)!.classList.contains(name)).toBe(true);
      }
    }
  });
});
