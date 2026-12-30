import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_WORKSPACE_PAGE, type HarnessWorkspacePage } from "@decaf-ts/harness-core/ui/common";
import { GIT_HOST } from "../../transport/git-host";
import type { GitLogEntry, GitStatusResult } from "../../../shared/index";
import { fakeTransport } from "../../testing/fake-transport";
import en from "../../i18n/en.json";
import type { DcfHarnessGitChangesComponent as Changes } from "./changes.component";

type Fixture = ComponentFixture<Changes>;

const statusOf = (count: number): GitStatusResult => ({
  isRepo: true,
  branch: "main",
  upstream: "origin/main",
  ahead: 0,
  behind: 0,
  root: "/w",
  repositories: ["/w"],
  truncated: false,
  entries: Array.from({ length: count }, (_value, index) => ({
    path: `src/file${index}.ts`,
    xy: " M",
    unstaged: { additions: 1, deletions: 0 },
  })),
});

const commitOf = (index: number): GitLogEntry => ({
  hash: `hash${index}`,
  hashFull: `hash${index}full`,
  subject: `commit ${index}`,
  author: "someone",
  date: "2020-01-01",
  refs: "",
});

describe("DcfHarnessGitChangesComponent with many files", () => {
  let DcfHarnessGitChangesComponent: typeof Changes;
  let fixture: Fixture | undefined;
  let transport: ReturnType<typeof fakeTransport>;
  const host = { openDiff: vi.fn(), openFile: vi.fn() };
  const pageStub: Partial<HarnessWorkspacePage> = {
    activeSessionId: signal<string | null>("s1"),
    draftSessionId: signal<string | null>("s1"),
  };

  beforeAll(async () => {
    ({ DcfHarnessGitChangesComponent } = await import("./changes.component"));
  });

  const root = (): HTMLElement => fixture!.nativeElement as HTMLElement;
  const all = (testid: string) => Array.from(root().querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`));
  const one = (testid: string) => all(testid)[0];
  const press = (testid: string, index = 0) => {
    const element = all(testid)[index];
    (element.querySelector("button") ?? element).click();
    fixture!.detectChanges();
  };
  const until = (assert: () => void) =>
    vi.waitFor(() => {
      fixture!.detectChanges();
      assert();
    });
  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 6; turn += 1) {
      fixture!.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture!.detectChanges();
  };
  const blocks = () => all("git-diff-file");
  const block = (path: string) =>
    root().querySelector<HTMLElement>(`[data-testid="git-diff-file"][data-path="${path}"]`);
  const type = (element: HTMLElement | undefined, value: string) => {
    const field = (element?.querySelector("input, textarea") ?? element) as HTMLInputElement | HTMLTextAreaElement;
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    fixture!.detectChanges();
  };

  async function mount(
    status: GitStatusResult,
    options: { list?: boolean; setup?: (value: ReturnType<typeof fakeTransport>) => void } = {}
  ): Promise<void> {
    fixture?.destroy();
    document.body.replaceChildren();
    transport = fakeTransport(status);
    const config = await transport.config();
    if (options.list) transport.config.mockResolvedValue({ ...config, fileListOpen: true });
    options.setup?.(transport);
    fixture = TestBed.createComponent(DcfHarnessGitChangesComponent);
    const values = {
      transport,
      workspaceId: "w1",
      workspacePath: "/w",
      saveState: () => undefined,
    };
    for (const [name, value] of Object.entries(values)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    document.body.appendChild(root());
    await until(() => expect(transport.status).toHaveBeenCalled());
    await until(() => expect(one("git-diff-list")).toBeTruthy());
    await settle();
  }

  beforeEach(async () => {
    host.openDiff.mockReset();
    host.openFile.mockReset();
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitChangesComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: GIT_HOST, useValue: host },
        { provide: HARNESS_WORKSPACE_PAGE, useFactory: () => pageStub },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => {
    fixture?.destroy();
    fixture = undefined;
    document.body.replaceChildren();
  });

  it("[GP-V1] bounds the rendered rows for 500 and 2000 files and requests no diff while all are collapsed", async () => {
    for (const count of [500, 2000]) {
      await mount(statusOf(count), { list: true });
      expect(blocks().length).toBeLessThan(60);
      expect(all("git-file-list-row").length).toBeLessThan(60);
      expect(transport.diff).not.toHaveBeenCalled();
    }
  });

  it("[GP-V2] 80 source files below the Large diff threshold load only the visible diffs", async () => {
    await mount(statusOf(80));
    expect(one("git-large-diff")).toBeUndefined();
    expect(blocks().length).toBeGreaterThan(0);
    expect(blocks().length).toBeLessThan(10);
    expect(transport.diff.mock.calls.length).toBeGreaterThan(0);
    expect(transport.diff.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("[GP-V3] go to file, find and viewed marks reach files outside the rendered window", async () => {
    await mount(statusOf(2000));
    expect(block("src/file1999.ts")).toBeNull();
    press("git-more-button");
    await until(() => expect(one("git-panel-menu")).toBeTruthy());
    await settle();
    press("git-panel-menu-go-to-file");
    await until(() => expect(one("git-go-to-file-menu")).toBeTruthy());
    type(one("git-go-to-file-menu-search"), "file1999");
    await settle();
    one("git-go-to-file-menu-src/file1999.ts")!.click();
    fixture!.detectChanges();
    await until(() => expect(block("src/file1999.ts")?.hasAttribute("data-expanded")).toBe(true));
    await until(() =>
      expect(document.activeElement).toBe(block("src/file1999.ts")?.querySelector('[data-testid="git-file-name"] button'))
    );
    expect(blocks().length).toBeLessThan(60);

    const viewed = block("src/file1999.ts")!.querySelector<HTMLElement>('[data-testid="git-file-viewed"]')!;
    (viewed.querySelector("button") ?? viewed).click();
    fixture!.detectChanges();
    await until(() => expect(block("src/file1999.ts")?.hasAttribute("data-expanded")).toBe(false));
    expect(block("src/file1999.ts")?.querySelector('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBe("true");

    const scroll = one("git-diff-scroll")!;
    scroll.scrollTop = 0;
    scroll.dispatchEvent(new Event("scroll"));
    fixture!.detectChanges();
    await until(() => expect(block("src/file0.ts")).toBeTruthy());
    expect(block("src/file1999.ts")).toBeNull();

    press("git-more-button");
    await until(() => expect(one("git-panel-menu")).toBeTruthy());
    await settle();
    press("git-panel-menu-find");
    await until(() => expect(one("git-find-bar")).toBeTruthy());
    type(one("git-find-input"), "file1999.ts");
    await until(() => expect(one("git-find-count")?.textContent?.trim()).toBe("1 of 1"));
    await until(() => expect(block("src/file1999.ts")).toBeTruthy());
    expect(block("src/file1999.ts")?.querySelector('[data-testid="git-file-row"]')?.getAttribute("data-viewed")).toBe("true");
  });

  it("[GP-V4] the commit dialog lists 100 files at first and the commits list one server page", async () => {
    await mount(statusOf(2000), {
      list: true,
      setup: (value) =>
        value.log.mockImplementation((async (_workspaceId: string, limit = 20, skip = 0) =>
          Array.from({ length: Math.max(0, Math.min(limit, 2000 - skip)) }, (_value, index) => commitOf(skip + index))) as never),
    });
    expect(all("git-list-commit").length).toBe(20);
    press("git-commit-button");
    await until(() => expect(one("git-commit-dialog")).toBeTruthy());
    await settle();
    const checkbox = one("git-commit-include")!;
    (checkbox.querySelector("input") ?? checkbox).click();
    fixture!.detectChanges();
    await settle();
    expect(all("git-commit-file").length).toBe(100);
  });
});
