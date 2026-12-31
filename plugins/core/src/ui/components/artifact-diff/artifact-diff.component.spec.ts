import { Component, ElementRef, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { AngularEngineKeys, I18nParser, NgxMediaService } from "@decaf-ts/for-angular";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { DcfHarnessGitArtifactDiffComponent, diffArtifactText } from "./artifact-diff.component";
import { artifactDiffTheme } from "./theme";

@Component({
  imports: [DcfHarnessGitArtifactDiffComponent],
  template: `<ng-template #draw let-line let-side="side">{{ side }}:{{ line.text }}</ng-template>
    <ngx-decaf-harness-git-artifact-diff className="caller" [previous]="previous()" [current]="current()" [previousStart]="10" [currentStart]="20" [enableDarkMode]="follow()" [lineTemplate]="draw" />`,
})
class HostComponent {
  readonly previous = signal<string | string[]>("same\nold\ngone\nend");
  readonly current = signal<string | string[]>("same\nnew\nend\nmore");
  readonly follow = signal(true);
}

describe("DcfHarnessGitArtifactDiffComponent", () => {
  const dark = signal(false);

  function mount(): ComponentFixture<HostComponent> {
    dark.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (element: ElementRef<HTMLElement>, name: string, on: boolean) =>
              element.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  }

  const lines = (fixture: ComponentFixture<HostComponent>): HTMLElement[] => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-slot="line"]'),
  ];
  const carries = (element: Element | null, classes: string): boolean =>
    !!element && classes.split(" ").every((token) => element.classList.contains(token));

  it("draws each side of a row through the template, with both line numbers", () => {
    const fixture = mount();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-slot="line-number"]')).toBeNull();
    const drawn = lines(fixture).map((line) => [
      line.dataset["lineKind"],
      [...line.children].slice(0, 2).map((number) => number.textContent),
      line.children[3].textContent,
    ]);
    expect(drawn).toEqual([
      ["equal", ["10", "20"], "current:same"],
      ["removed", ["11", ""], "previous:old"],
      ["added", ["", "21"], "current:new"],
      ["removed", ["12", ""], "previous:gone"],
      ["equal", ["13", "22"], "current:end"],
      ["added", ["", "23"], "current:more"],
    ]);
  });

  it("says added and removed to a screen reader, and draws equal texts", () => {
    const fixture = mount();
    const said = (): (string | null)[] =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('[data-slot="sr"]')].map((node) => node.textContent);
    expect(said()).toHaveLength(4);
    expect(said()[0]).toContain("removed_line");
    expect(said()[1]).toContain("added_line");
    fixture.componentInstance.previous.set("a");
    fixture.componentInstance.current.set("a");
    fixture.detectChanges();
    expect(said()).toEqual([]);
    expect(lines(fixture)).toHaveLength(1);
  });

  it("renders its class slots and joins the caller classes", () => {
    const fixture = mount();
    const root = fixture.nativeElement as HTMLElement;
    expect(carries(root.querySelector("section"), `${artifactDiffTheme.root} caller`)).toBe(true);
    expect(carries(root.querySelector('[role="list"]'), artifactDiffTheme.inline)).toBe(true);
    for (const kind of ["equal", "added", "removed"] as const)
      expect(
        carries(root.querySelector(`[data-line-kind="${kind}"]`), `${artifactDiffTheme.line} ${artifactDiffTheme.lineState[kind]}`),
        kind
      ).toBe(true);
  });

  it("follows the dark palette unless told not to", () => {
    const fixture = mount();
    const host = (fixture.nativeElement as HTMLElement).querySelector("ngx-decaf-harness-git-artifact-diff")!;
    dark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    fixture.componentInstance.follow.set(false);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it("draws plain text without a template, and counts and equal texts in the header", () => {
    mount();
    const fixture = TestBed.createComponent(DcfHarnessGitArtifactDiffComponent);
    const root = fixture.nativeElement as HTMLElement;
    const draw = (previous: string, current: string): void => {
      fixture.componentRef.setInput("previous", previous);
      fixture.componentRef.setInput("current", current);
      fixture.detectChanges();
    };
    fixture.componentRef.setInput("showHeader", true);
    draw("a", "b\nc");
    expect(root.querySelector('[data-slot="added"]')!.textContent!.trim()).toBe("2");
    expect(root.querySelector('[data-slot="removed"]')!.textContent!.trim()).toBe("1");
    expect(root.querySelector('[data-line-kind="removed"]')!.textContent).toContain("a");
    draw("a", "a");
    expect(root.querySelector("ngx-decaf-harness-settings-empty")).not.toBeNull();
    expect(root.querySelector('[role="list"]')).toBeNull();
  });

  it("returns no rows for two empty texts", () => {
    expect(diffArtifactText("", "")).toEqual([]);
  });
  it("keeps identical lines as equal rows with both line numbers", () => {
    const rows = diffArtifactText("alpha\nbeta", "alpha\nbeta");
    expect(rows).toEqual([
      { kind: "equal", previous: { number: 1, text: "alpha" }, current: { number: 1, text: "alpha" } },
      { kind: "equal", previous: { number: 2, text: "beta" }, current: { number: 2, text: "beta" } },
    ]);
  });
  it("pairs a replaced line as a changed row", () => {
    const rows = diffArtifactText("alpha\nbeta", "alpha\nBETA");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toEqual({
      kind: "changed",
      previous: { number: 2, text: "beta" },
      current: { number: 2, text: "BETA" },
    });
  });
  it("detects pure additions and removals", () => {
    const added = diffArtifactText("alpha", "alpha\nbeta\ngamma");
    const removed = diffArtifactText("alpha\nbeta\ngamma", "alpha");
    expect(added.filter((row) => row.kind === "added")).toHaveLength(2);
    expect(removed.filter((row) => row.kind === "removed")).toHaveLength(2);
  });
  it("numbers lines independently on each side", () => {
    const rows = diffArtifactText("a\nb\nc", "x\na\nb\nc\ny");
    const added = rows.filter((row) => row.kind === "added");
    expect(added.map((row) => row.current?.number)).toEqual([1, 5]);
    expect(rows[0].previous).toBeUndefined();
  });
  it("handles a non-trivial edit in the middle of the document", () => {
    const previous = ["header", "one", "two", "three", "footer"].join("\n");
    const current = ["header", "one", "TWO", "three", "footer", "extra"].join("\n");
    const rows = diffArtifactText(previous, current);
    expect(rows.filter((row) => row.kind === "changed")).toHaveLength(1);
    expect(rows.filter((row) => row.kind === "added")).toHaveLength(1);
    expect(rows.filter((row) => row.kind === "equal")).toHaveLength(4);
  });

  it("replaces the whole block when the texts are too large to compare", () => {
    const rows = diffArtifactText(Array(600).fill("a"), Array(600).fill("a"));
    expect(rows).toHaveLength(600);
    expect(rows.every((row) => row.kind === "changed")).toBe(true);
  });
});


@Component({
  imports: [DcfHarnessGitArtifactDiffComponent],
  template: `
    <ng-template #draw let-line let-side="side">{{ side }}:{{ line.text }}</ng-template>
    <ng-template #footer let-line let-side="side" let-close="close" let-range="range">
      <span data-slot="footer-line">{{ side }}:{{ line.number }}:{{ line.text }}</span>
      <span data-slot="footer-range">{{ side }}:{{ range.from }}-{{ range.to }}</span>
      <button type="button" data-slot="footer-close" (click)="close()">close</button>
    </ng-template>
    <ngx-decaf-harness-git-artifact-diff
      [previous]="previous()"
      [current]="current()"
      [sideBySide]="split()"
      [wrap]="wrap()"
      [gutterBar]="bar()"
      [lineAction]="action()"
      [lineFooter]="footer"
      [lineTemplate]="draw"
      [(activeLine)]="active"
      [(markAnchor)]="markAnchor"
      [(markEnd)]="markEnd"
    />
  `,
})
class OptionsHostComponent {
  readonly previous = signal("same\nold");
  readonly current = signal("same\nnew\nextra");
  readonly split = signal(false);
  readonly wrap = signal(true);
  readonly bar = signal(false);
  readonly action = signal<string | undefined>(undefined);
  readonly active = signal<string | null>(null);
  readonly markAnchor = signal<string | null>(null);
  readonly markEnd = signal<string | null>(null);
}

describe("DcfHarnessGitArtifactDiffComponent options", () => {
  function mountOptions(): ComponentFixture<OptionsHostComponent> {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (element: ElementRef<HTMLElement>, name: string, on: boolean) =>
              element.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", {
      component: { agent: { artifact_diff: { label: "Differences", mark_line: "Mark line {n}" } } },
    });
    translate.use("en");
    const fixture = TestBed.createComponent(OptionsHostComponent);
    fixture.detectChanges();
    return fixture;
  }
  const root = (fixture: ComponentFixture<OptionsHostComponent>): HTMLElement =>
    fixture.nativeElement as HTMLElement;

  it("[GP-C10] keeps today's markup without the new inputs", () => {
    const fixture = mountOptions();
    const html = root(fixture);
    expect(html.querySelector('[data-slot="split"]')).toBeNull();
    expect(html.querySelector('[data-slot="line-action"]')).toBeNull();
    expect(html.querySelector('[data-slot="line-footer"]')).toBeNull();
    expect(html.querySelector('[data-slot="inline"]')).not.toBeNull();
    expect(html.querySelector('[data-slot="line"]')!.classList.contains("whitespace-pre-wrap")).toBe(true);
  });

  it("[GP-C10] draws split columns with filler rows and side line numbers", () => {
    const fixture = mountOptions();
    fixture.componentInstance.split.set(true);
    fixture.detectChanges();
    const html = root(fixture);
    expect(html.querySelector('[data-slot="split"]')).not.toBeNull();
    const rows = [...html.querySelectorAll<HTMLElement>('[data-slot="row"]')];
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => [...row.querySelectorAll('[data-slot="line"]')].map((cell) => cell.getAttribute("data-side")))).toEqual([
      ["previous", "current"],
      ["previous", "current"],
      ["current"],
    ]);
    expect(rows[2].querySelector('[data-slot="filler"]')).not.toBeNull();
    const first = rows[1].querySelectorAll<HTMLElement>('[data-slot="line"]');
    expect(first[0].textContent).toContain("old");
    expect(first[1].textContent).toContain("new");
    expect(first[0].querySelector('[data-slot="sr"]')!.textContent).toContain("removed_line");
    expect(first[1].querySelector('[data-slot="sr"]')!.textContent).toContain("added_line");
  });

  it("[GP-C10] scrolls long lines when wrap is off and marks the gutter when asked", () => {
    const fixture = mountOptions();
    fixture.componentInstance.wrap.set(false);
    fixture.componentInstance.bar.set(true);
    fixture.detectChanges();
    const html = root(fixture);
    expect(html.querySelector('[data-slot="inline"]')!.classList.contains("overflow-x-auto")).toBe(true);
    const removed = html.querySelector<HTMLElement>('[data-line-kind="removed"]')!;
    expect(removed.classList.contains("whitespace-pre")).toBe(true);
    expect(removed.classList.contains("border-l-[3px]")).toBe(true);
    expect(html.querySelector<HTMLElement>('[data-line-kind="equal"]')!.classList.contains("border-l-[3px]")).toBe(false);
  });

  it("[GP-C10] shows a named + on each line and opens its footer slot under that line", () => {
    const fixture = mountOptions();
    fixture.componentInstance.action.set("Add comment");
    fixture.detectChanges();
    const html = root(fixture);
    const buttons = [...html.querySelectorAll<HTMLButtonElement>('[data-slot="line-action"]')];
    expect(buttons.length).toBe(4);
    expect(buttons[0].textContent!.trim()).toBe("+");
    expect(buttons[0].getAttribute("aria-label")).toBe("Add comment");
    expect(buttons[0].hasAttribute("title")).toBe(false);
    expect(buttons[0].classList.contains("dcf-tooltip-parent")).toBe(true);
    buttons[1].click();
    fixture.detectChanges();
    const footer = html.querySelector('[data-slot="line-footer"]')!;
    expect(footer).not.toBeNull();
    expect(footer.textContent).toContain("previous:2:old");
    expect(fixture.componentInstance.active()).toBe("previous:2");
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-slot="footer-close"]')!.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-slot="line-footer"]')).toBeNull();
    expect(fixture.componentInstance.active()).toBeNull();
  });

  it("[GP-C49] marks a line from its number, extends the mark with Shift and opens the footer for the range", () => {
    const fixture = mountOptions();
    const html = root(fixture);
    const numbers = (): HTMLElement[] => [...html.querySelectorAll<HTMLElement>('[data-slot="line-number"]')];
    expect(numbers()).toHaveLength(4);
    const [first, , currentTwo, currentThree] = numbers();
    expect(first.tagName.toLowerCase()).toBe("ngx-decaf-button");
    expect(first.getAttribute("aria-label")).toBe("Mark line 1");
    expect(first.querySelector("button")?.getAttribute("aria-label")).toBe("Mark line 1");
    first.querySelector("button")!.click();
    fixture.detectChanges();
    expect(html.querySelector('[data-slot="line-footer"]')).toBeNull();
    expect(fixture.componentInstance.active()).toBeNull();
    expect(first.getAttribute("aria-pressed")).toBe("true");
    const equalRow = html.querySelector<HTMLElement>('[data-line-kind="equal"]')!;
    expect(equalRow.getAttribute("data-line-selected")).toBe("true");
    expect(artifactDiffTheme.lineRange.split(" ").every((token) => equalRow.classList.contains(token))).toBe(true);
    currentThree.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    expect(currentTwo.querySelector("button")!.getAttribute("aria-pressed")).toBe("true");
    expect(currentThree.querySelector("button")!.getAttribute("aria-pressed")).toBe("true");
    expect(html.querySelectorAll('[data-line-selected="true"]')).toHaveLength(3);
    fixture.componentInstance.action.set("Add comment");
    fixture.detectChanges();
    const actions = [...html.querySelectorAll<HTMLElement>('[data-slot="line-action"]')];
    actions[2].querySelector("button")!.click();
    fixture.detectChanges();
    const footer = html.querySelector('[data-slot="line-footer"]')!;
    expect(footer).not.toBeNull();
    expect(footer.querySelector('[data-slot="footer-line"]')!.textContent).toBe("current:1:same");
    expect(footer.querySelector('[data-slot="footer-range"]')!.textContent).toBe("current:1-3");
    expect(fixture.componentInstance.active()).toBe("current:1");
    (html.querySelector('[data-slot="footer-close"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(html.querySelector('[data-slot="line-footer"]')).toBeNull();
    expect(html.querySelectorAll('[data-line-selected="true"]')).toHaveLength(0);
  });

  it("[GP-C49] marks below the anchor, resets on the other side and clears on Escape", () => {
    const fixture = mountOptions();
    const html = root(fixture);
    const numbers = (): HTMLElement[] => [...html.querySelectorAll<HTMLElement>('[data-slot="line-number"]')];
    // [0] current:1 (equal), [1] previous:2 (removed), [2] current:2, [3] current:3
    numbers()[3].querySelector("button")!.click();
    numbers()[2].querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    expect(numbers()[2].getAttribute("aria-pressed")).toBe("true");
    expect(numbers()[3].getAttribute("aria-pressed")).toBe("true");
    // a shift-click on the other side starts a new single-line mark there
    numbers()[1].querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    expect(numbers()[1].getAttribute("aria-pressed")).toBe("true");
    expect(numbers()[2].getAttribute("aria-pressed")).toBe("false");
    expect(numbers()[3].getAttribute("aria-pressed")).toBe("false");
    numbers()[1].querySelector("button")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    expect(html.querySelectorAll('[data-line-selected="true"]')).toHaveLength(0);
  });

  it("[GP-C49] keeps the mark through the markAnchor and markEnd models", () => {
    const fixture = mountOptions();
    const html = root(fixture);
    const numbers = (): HTMLElement[] => [...html.querySelectorAll<HTMLElement>('[data-slot="line-number"]')];
    const selected = (): number => html.querySelectorAll('[data-line-selected="true"]').length;
    // A host that remounts the diff restores the mark by setting the models.
    fixture.componentInstance.markAnchor.set("current:1");
    fixture.componentInstance.markEnd.set("current:2");
    fixture.detectChanges();
    expect(selected()).toBe(2);
    expect(numbers()[0].getAttribute("aria-pressed")).toBe("true");
    expect(numbers()[2].getAttribute("aria-pressed")).toBe("true");
    // Clicking a line number writes the models back to the host.
    numbers()[1].querySelector("button")!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.markAnchor()).toBe("previous:2");
    expect(fixture.componentInstance.markEnd()).toBeNull();
    expect(selected()).toBe(1);
  });

  it("[GP-C49] marks and extends from the keyboard and keeps the + Shift-click range", () => {
    const fixture = mountOptions();
    fixture.componentInstance.action.set("Add comment");
    fixture.detectChanges();
    const html = root(fixture);
    const numbers = (): HTMLElement[] => [...html.querySelectorAll<HTMLElement>('[data-slot="line-number"]')];
    // inline rows: [0] equal current 1, [1] removed previous 2, [2] added current 2, [3] added current 3
    numbers()[0].querySelector("button")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    fixture.detectChanges();
    expect(numbers()[0].getAttribute("aria-pressed")).toBe("true");
    numbers()[2].querySelector("button")!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true })
    );
    fixture.detectChanges();
    expect(numbers()[2].getAttribute("aria-pressed")).toBe("true");
    const actions = [...html.querySelectorAll<HTMLElement>('[data-slot="line-action"]')];
    actions[0].querySelector("button")!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe("current:1");
    expect(html.querySelector('[data-slot="footer-range"]')!.textContent).toBe("current:1-2");
    // the + way still works: open on one line and shift-click another +
    actions[0].querySelector("button")!.click();
    fixture.detectChanges();
    actions[2].querySelector("button")!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.active()).toBe("current:2");
    actions[3].querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    fixture.detectChanges();
    expect(html.querySelector('[data-slot="footer-range"]')!.textContent).toBe("current:2-3");
  });

  it("[GP-F1] draws the line action with the kit button and keeps its name and tooltip", () => {
    const fixture = mountOptions();
    fixture.componentInstance.action.set("Add comment");
    fixture.detectChanges();
    const html = root(fixture);
    const actions = [...html.querySelectorAll<HTMLElement>('[data-slot="line-action"]')];
    expect(actions.length).toBe(4);
    for (const action of actions) {
      expect(action.tagName.toLowerCase()).toBe("ngx-decaf-button");
      const button = action.querySelector("button");
      expect(button).toBeTruthy();
      expect(button?.getAttribute("aria-label")).toBe("Add comment");
      expect(action.hasAttribute("title")).toBe(false);
      expect(action.classList.contains("dcf-tooltip-parent")).toBe(true);
      for (const name of ["inline-flex", "size-4", "shrink-0", "self-start"]) {
        expect(action.classList.contains(name)).toBe(true);
      }
    }
  });
});
