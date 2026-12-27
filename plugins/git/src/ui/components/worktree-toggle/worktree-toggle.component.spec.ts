import { signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import { HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessGitWorktreeToggleComponent } from "./worktree-toggle.component";

const TRANSLATIONS = {
  harness: {
    git: {
      selector: {
        worktree: {
          toggle: {
            label: "Worktree",
            description: "Create a new isolated worktree for this conversation when the first message is sent.",
          },
        },
      },
    },
  },
};

describe("DcfHarnessGitWorktreeToggleComponent", () => {
  const page = {
    newSessionIsolationAvailable: signal(true),
    newSessionIsolate: signal(false),
    newSessionIsolating: signal(false),
    setNewSessionIsolate: vi.fn(),
  };

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  let fixture: ComponentFixture<DcfHarnessGitWorktreeToggleComponent>;

  const mount = (): void => {
    fixture = TestBed.createComponent(DcfHarnessGitWorktreeToggleComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    page.newSessionIsolationAvailable.set(true);
    page.newSessionIsolate.set(false);
    page.newSessionIsolating.set(false);
    await TestBed.configureTestingModule({
      imports: [DcfHarnessGitWorktreeToggleComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
      ],
    }).compileComponents();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", TRANSLATIONS);
    translate.setDefaultLang("en");
    translate.use("en");
  });

  afterEach(() => fixture?.destroy());

  it("draws nothing when the worktree choice does not apply", () => {
    page.newSessionIsolationAvailable.set(false);
    mount();
    expect(root().querySelector('[data-testid="git-worktree-toggle"]')).toBeNull();
  });

  it("shows the name and the description, reflects the choice and toggles it", () => {
    page.newSessionIsolate.set(true);
    mount();
    const checkbox = root().querySelector<HTMLInputElement>('[data-testid="git-worktree-checkbox"] input')!;
    const description = root().querySelector<HTMLElement>('[data-testid="git-worktree-description"]')!;
    expect(root().textContent).toContain("Worktree");
    expect(description.id).toBeTruthy();
    expect(description.textContent).toContain("Create a new isolated worktree");
    expect(checkbox.checked).toBe(true);
    expect(checkbox.getAttribute("aria-describedby")).toContain(description.id);

    checkbox.checked = false;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    fixture.detectChanges();
    expect(page.setNewSessionIsolate).toHaveBeenCalledWith(false);
  });

  it("is disabled while the worktree of the first message is being created", () => {
    page.newSessionIsolating.set(true);
    mount();
    const checkbox = root().querySelector<HTMLInputElement>('[data-testid="git-worktree-checkbox"] input')!;
    expect(checkbox.disabled).toBe(true);
  });
});
