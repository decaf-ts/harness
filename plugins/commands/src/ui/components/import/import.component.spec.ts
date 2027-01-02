/**
 * @module harness-commands/ui/components/import/spec
 * @summary The import window drawn alone, opened through the real state.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../i18n/en.json";
import { DcfHarnessCommandsService } from "../../services/state.service";
import { COMMANDS_TRANSPORT } from "../../transport/token";
import { DcfHarnessCommandsImportComponent } from "./import.component";

const candidate = (name: string, skipReason?: string) => ({
  path: `/x/${name}.md`,
  name,
  description: `Does ${name}.`,
  argumentHint: "",
  importable: !skipReason,
  skipReason,
});

function makeTransport() {
  return {
    projects: vi.fn().mockResolvedValue([]),
    list: vi.fn().mockResolvedValue({ commands: [], diagnostics: [] }),
    scan: vi.fn().mockResolvedValue([
      { id: "claude-code", installed: true, candidates: [candidate("one"), candidate("two", "sameNameExists")] },
      { id: "codex", installed: false, candidates: [] },
      { id: "opencode", installed: true, candidates: [candidate("three"), candidate("four")] },
    ]),
    import: vi.fn().mockResolvedValue([
      { path: "/x/one.md", name: "one", status: "imported" },
      { path: "/x/three.md", name: "three", status: "failed", reason: { code: "tooLarge", params: {} } },
      { path: "/x/four.md", name: "four", status: "failed" },
    ]),
  };
}

let fixture: ComponentFixture<DcfHarnessCommandsImportComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const byId = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const click = async (target: HTMLElement): Promise<void> => {
  (target.querySelector<HTMLElement>("button, input") ?? target).click();
  await fixture.whenStable();
  fixture.detectChanges();
};
const toggle = (program: string): HTMLElement => byId(`commands-group-${program}`)!;
const expanded = (program: string): string | null =>
  (toggle(program).querySelector("button") ?? toggle(program)).getAttribute("aria-expanded");
const boxes = (): HTMLInputElement[] => all('[data-testid="commands-candidate"] input') as HTMLInputElement[];
const checked = (): boolean[] => boxes().map((box) => box.checked);
const dialog = (): string => byId("commands-import-dialog")!.textContent!;
const alerts = (): string[] =>
  all('[data-testid="commands-import-dialog"] [role="alert"]').map((alert) => alert.textContent!.replace(/\s+/g, " ").trim());

async function mount() {
  const transport = makeTransport();
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: COMMANDS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessCommandsImportComponent);
  document.body.appendChild(fixture.nativeElement);
  TestBed.inject(DcfHarnessCommandsService).openImport();
  await until(() => expect(byId("commands-group-opencode")).not.toBeNull());
  return transport;
}

afterEach(() => {
  fixture.destroy();
  document.body.replaceChildren();
});

describe("DcfHarnessCommandsImportComponent", () => {
  it("C39 lists the programs closed", async () => {
    await mount();
    expect(all('[data-testid="commands-candidate"]')).toHaveLength(0);
    for (const [program, name, count] of [
      ["claude-code", "Claude Code", "1"],
      ["codex", "Codex", "0"],
      ["opencode", "OpenCode", "2"],
    ]) {
      expect(expanded(program)).toBe("false");
      expect(toggle(program).textContent).toContain(name);
      expect(toggle(program).textContent!.replace(/\D/g, "")).toBe(count);
      expect(toggle(program).textContent!.includes("Not installed")).toBe(program === "codex");
    }
  });

  it("C40 selects what can be imported", async () => {
    await mount();
    expect(byId("dialog-controls")!.querySelector('[data-testid="commands-rescan"]')).not.toBeNull();
    expect(byId("dialog-footer")!.querySelectorAll("button")).toHaveLength(1);
    expect(byId("commands-import-run")).not.toBeNull();
    expect(byId("commands-import-mode")!.querySelector('[role="combobox"]')!.parentElement!.getAttribute("class")).not.toContain("min-h-9");
    await click(toggle("claude-code"));
    await click(toggle("opencode"));

    await click(byId("commands-select-all")!);
    expect(checked()).toEqual([true, false, true, true]);
    expect(dialog()).toContain("3/3 selected");

    await click(byId("commands-select-all")!);
    expect(checked()).toEqual([false, false, false, false]);
    expect(dialog()).toContain("0/3 selected");

    expect(boxes().map((box) => box.disabled)).toEqual([false, true, false, false]);
    expect(all('[data-testid="commands-candidate"]')[1].textContent).toContain(
      en.settings.commands.skip.sameNameExists
    );
  });

  it("C41 imports as a link and reports", async () => {
    const transport = await mount();
    await click(toggle("claude-code"));
    const mode = byId("commands-import-mode")!;
    expect(mode.querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("Import mode");
    await click(mode.querySelector<HTMLElement>('[role="combobox"]')!);
    await click(all('[role="option"]').find((option) => option.textContent!.trim() === "Symlink")!);
    await click(byId("commands-select-all")!);
    await click(byId("commands-import-run")!);

    expect(transport.import).toHaveBeenCalledExactlyOnceWith({
      paths: ["/x/one.md", "/x/three.md", "/x/four.md"],
      mode: "symlink",
    });
    await until(() => expect(byId("commands-import-results")).not.toBeNull());
    expect(byId("commands-import-results")!.textContent).toContain("Imported: 1 · Skipped: 0 · Failed: 2");
    expect(alerts()).toEqual([
      `three: ${en.settings.commands.errors.tooLarge}`,
      `four: ${en.settings.commands.errors.operationFailed}`,
    ]);

    await click(byId("commands-rescan")!);
    await until(() => expect(dialog()).toContain("0/3 selected"));
    expect(transport.scan).toHaveBeenCalledTimes(2);
    expect(byId("commands-import-results")).toBeNull();
    expect(alerts()).toEqual([]);
    expect(checked()).toEqual([false, false]);
  });
});
