import { Component, ElementRef, signal } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { AngularEngineKeys, NgxMediaService } from "@decaf-ts/for-angular";
import { provideTranslateService } from "@ngx-translate/core";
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
    const drawn = lines(mount()).map((line) => [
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
