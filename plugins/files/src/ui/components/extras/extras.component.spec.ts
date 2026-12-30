/**
 * @module harness-files/ui/components/extras/extras.component.spec
 * @description Coverage of the extras list of the Files settings (C72).
 */
import { ElementRef, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { NgxMediaService } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import { of } from "rxjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FILES_EXTRAS,
  type FilesExtraJob,
  type FilesExtraSummary,
  type IFilesExtrasTransport,
} from "../../../shared/extras";
import { WORKSPACE_FILES_EXTRAS } from "../../transport/extras.transport";
import { DcfHarnessFilesExtrasComponent } from "./extras.component";

function summaries(states: Record<string, FilesExtraSummary["state"]> = {}): FilesExtraSummary[] {
  return FILES_EXTRAS.map((extra) => ({
    id: extra.id,
    version: extra.version,
    state: states[extra.id] ?? "absent",
    bytes: extra.bytes,
    host: extra.host,
    licence: extra.licence,
    files: extra.packages.flatMap((archive) =>
      archive.files.map((file) => ({ ...file, package: archive.name }))
    ),
  }));
}

class FakeExtras implements IFilesExtrasTransport {
  states: Record<string, FilesExtraSummary["state"]> = {};
  readonly list = vi.fn(async () => summaries(this.states));
  readonly install = vi.fn(async (id: FilesExtraJob["id"]) => ({ id, state: "downloading" as const, progress: 0 }));
  readonly cancel = vi.fn(async () => ({ id: null, state: "idle" as const }));
  readonly remove = vi.fn(async (id: FilesExtraJob["id"]) => ({ id: id as never, state: "absent" as const }));
  readonly file = vi.fn(async () => new Blob([]));
  readonly events = vi.fn(async (onJob: (job: FilesExtraJob) => void, signal?: AbortSignal) => {
    this.onJob = onJob;
    this.signal = signal;
  });
  onJob?: (job: FilesExtraJob) => void;
  signal?: AbortSignal;
}

describe("DcfHarnessFilesExtrasComponent", () => {
  const dark = signal(false);
  let extras: FakeExtras;
  let fixture: ComponentFixture<DcfHarnessFilesExtrasComponent>;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = (id: string): HTMLElement | null => root().querySelector(`[data-testid="${id}"]`);
  const button = (id: string): HTMLButtonElement => find(id)!.querySelector("button")!;
  const click = (id: string): void => {
    button(id).click();
    fixture.detectChanges();
  };
  const job = (value: FilesExtraJob): void => {
    extras.onJob!(value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    extras = new FakeExtras();
    TestBed.configureTestingModule({
      imports: [DcfHarnessFilesExtrasComponent],
      providers: [
        { provide: WORKSPACE_FILES_EXTRAS, useValue: extras },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: dark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
        {
          provide: TranslateService,
          useValue: {
            instant: (key: string) => key,
            get: (key: string, params?: Record<string, unknown>) =>
              of(params ? `${key} ${Object.values(params).join(" ")}` : key),
            getCurrentLang: () => "en",
            getFallbackLang: () => "en",
            onLangChange: of({ lang: "en" }),
            onTranslationChange: of({}),
            onDefaultLangChange: of({}),
            onFallbackLangChange: of({}),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(DcfHarnessFilesExtrasComponent);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(find("files-extra-languages")).not.toBeNull();
    });
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it("C72 extras are listed installed cancelled and removed", async () => {
    expect(root().querySelectorAll('[data-testid^="files-extra-"]').length).toBeGreaterThan(0);
    const row = find("files-extra-languages")!;
    expect(row.textContent).toContain("harness.files.extras.item.languages.name");
    expect(row.textContent).toContain("harness.files.extras.item.languages.description");
    expect(row.textContent).toContain("registry.npmjs.org");
    expect(row.textContent).toContain("MIT");
    expect(find("files-extra-state")?.textContent).toContain("harness.files.extras.state.absent");
    expect(extras.install).not.toHaveBeenCalled();
    expect(extras.events).toHaveBeenCalledTimes(1);

    click("files-extra-install-languages");
    await vi.waitFor(() => expect(extras.install).toHaveBeenCalledWith("languages", expect.any(AbortSignal)));
    extras.states = { languages: "installing" };
    job({ id: "languages", state: "downloading", progress: 0.5 });
    expect(find("files-extra-state")?.textContent).toContain("harness.files.extras.state.installing");
    expect(find("files-extra-progress-languages")).not.toBeNull();
    expect(button("files-extra-cancel-languages")).toBeTruthy();

    click("files-extra-cancel-languages");
    await vi.waitFor(() => expect(extras.cancel).toHaveBeenCalledWith("languages", expect.any(AbortSignal)));

    extras.states = { languages: "installed" };
    job({ id: "languages", state: "ready" });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(find("files-extra-remove-languages")).not.toBeNull();
    });
    expect(find("files-extra-state")?.textContent).toContain("harness.files.extras.state.installed");

    extras.states = {};
    click("files-extra-remove-languages");
    await vi.waitFor(() => expect(extras.remove).toHaveBeenCalledWith("languages", expect.any(AbortSignal)));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(find("files-extra-install-languages")).not.toBeNull();
    });
  });

  it("each extra is a settings item with the button under the state on the control side", () => {
    const item = find("files-extra-languages")!.querySelector('[data-testid="settings-item"]')!;
    const [text, control] = Array.from(item.children);
    expect(text.textContent).toContain("harness.files.extras.item.languages.name");
    expect(text.textContent).toContain("registry.npmjs.org");
    const state = control.querySelector('[data-testid="files-extra-state"]')!;
    const install = control.querySelector('[data-testid="files-extra-install-languages"]')!;
    expect(state.compareDocumentPosition(install) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the failure reason of an install and offers it again", async () => {
    click("files-extra-install-word");
    job({ id: "word", state: "failed", code: "integrity" });
    expect(find("files-extra-failure")?.getAttribute("role")).toBe("alert");
    expect(find("files-extra-failure")?.textContent).toContain("harness.files.extras.failure.integrity");
    expect(find("files-extra-install-word")).not.toBeNull();
  });

  it("offers an install again for a damaged extra and says when the plugin is off", async () => {
    extras.states = { pdf: "damaged" };
    await (fixture.componentInstance as unknown as { refresh(): Promise<void> }).refresh();
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(find("files-extra-install-pdf")?.textContent).toContain("harness.files.extras.action.reinstall");
    });
    extras.list.mockRejectedValueOnce(Object.assign(new Error("not found"), { status: 404 }));
    await (fixture.componentInstance as unknown as { refresh(): Promise<void> }).refresh();
    fixture.detectChanges();
    expect(find("files-extras-offline")?.textContent).toContain("harness.files.extras.needsPlugin");
  });
});
