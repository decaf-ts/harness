/**
 * @module harness-commands/ui/components/list/spec
 * @summary The rows of the commands drawn alone, over the real state.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CustomCommandRow } from "../../../shared/types.js";
import en from "../../i18n/en.json";
import { CustomCommandsRequestError } from "../../transport/client";
import { COMMANDS_TRANSPORT } from "../../transport/token";
import { DcfHarnessCommandsListComponent } from "./list.component";

const row = (name: string, extra: Partial<CustomCommandRow> = {}): CustomCommandRow => ({
  id: `global:${name}`,
  name,
  scope: "global",
  origin: "created",
  description: `Does ${name}.`,
  argumentHint: "",
  enabled: true,
  ...extra,
});

function makeTransport(rows: CustomCommandRow[] = [row("alpha")]) {
  return {
    projects: vi.fn().mockResolvedValue([]),
    list: vi.fn().mockResolvedValue({ commands: rows, diagnostics: [] }),
    delete: vi.fn().mockResolvedValue(undefined),
  };
}

let fixture: ComponentFixture<DcfHarnessCommandsListComponent>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const byId = (id: string): HTMLElement | null => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);

function mount(transport = makeTransport()) {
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
  fixture = TestBed.createComponent(DcfHarnessCommandsListComponent);
  document.body.appendChild(fixture.nativeElement);
  fixture.detectChanges();
  return transport;
}

function unmount(): void {
  fixture.destroy();
  document.body.replaceChildren();
}

afterEach(unmount);

describe("DcfHarnessCommandsListComponent", () => {
  it("C42 tells its states apart", async () => {
    const pending = makeTransport();
    pending.list.mockReturnValue(new Promise(() => undefined));
    mount(pending);
    await until(() => expect(byId("settings-card-loading")).not.toBeNull());
    expect(byId("commands-empty")).toBeNull();
    expect(byId("settings-card-error")).toBeNull();
    unmount();

    mount(makeTransport([]));
    await until(() => expect(byId("commands-empty")).not.toBeNull());
    expect(byId("commands-empty")!.textContent).toContain(en.settings.commands.empty);
    expect(byId("settings-card-loading")).toBeNull();
    expect(byId("settings-card-error")).toBeNull();
    unmount();

    const failing = makeTransport();
    failing.list.mockRejectedValueOnce(new Error("boom"));
    mount(failing);
    await until(() => expect(byId("settings-card-error")).not.toBeNull());
    expect(byId("settings-card-error")!.querySelector('[role="alert"]')).not.toBeNull();
    expect(byId("settings-card-loading")).toBeNull();
    expect(byId("commands-empty")).toBeNull();
    byId("settings-card-retry")!.querySelector("button")!.click();
    await until(() => expect(all('[data-testid="commands-row"]')).toHaveLength(1));
    expect(failing.list).toHaveBeenCalledTimes(2);
    expect(byId("settings-card-error")).toBeNull();
  });

  it("C43 offers what each row can do", async () => {
    mount(
      makeTransport([
        row("alpha"),
        row("beta", { reserved: true, origin: "copy" }),
        row("gamma", { registrationError: { code: "registrationFailed", params: { name: "gamma" } } }),
      ])
    );
    await until(() => expect(all('[data-testid="commands-row"]')).toHaveLength(3));
    const [alpha, beta, gamma] = all('[data-testid="commands-row"]');
    const has = (of: HTMLElement, id: string): boolean => !!of.querySelector(`[data-testid="${id}"]`);
    const trash = (of: HTMLElement): HTMLButtonElement =>
      of.querySelector<HTMLButtonElement>('[data-testid="commands-row-delete"] button')!;

    expect([has(alpha, "commands-toggle"), has(alpha, "commands-edit"), trash(alpha).disabled]).toEqual([true, true, false]);
    expect([has(beta, "commands-toggle"), has(beta, "commands-edit"), trash(beta).disabled]).toEqual([false, false, true]);
    expect(alpha.querySelector('[role="alert"]')).toBeNull();
    expect(gamma.querySelector('[role="alert"]')!.textContent!.trim()).toBe("Another command already owns gamma.");
  });

  it("C44 deletes a link and says why it failed", async () => {
    const transport = mount(makeTransport([row("alpha", { origin: "symlink" })]));
    transport.delete.mockRejectedValue(new CustomCommandsRequestError({ code: "readOnly", params: {} }));
    await until(() => expect(all('[data-testid="commands-row"]')).toHaveLength(1));
    // The library window of the confirmation is stood in for.
    const component = fixture.componentInstance as unknown as { confirmDelete: (linked?: boolean) => Promise<boolean> };
    component.confirmDelete = vi.fn(async () => true);
    fixture.detectChanges();

    byId("commands-row-delete")!.querySelector("button")!.click();
    await until(() => expect(byId("commands-action-error")).not.toBeNull());
    expect(component.confirmDelete).toHaveBeenCalledExactlyOnceWith(true);
    expect(transport.delete).toHaveBeenCalledExactlyOnceWith("global:alpha");
    expect(byId("commands-action-error")!.getAttribute("role")).toBe("alert");
    expect(byId("commands-action-error")!.textContent!.trim()).toBe(en.settings.commands.errors.readOnly);
    expect(all('[data-testid="commands-row"]')).toHaveLength(1);
  });
});
