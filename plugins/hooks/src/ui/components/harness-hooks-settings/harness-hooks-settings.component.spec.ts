import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentFixture } from "@angular/core/testing";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { provideTranslateParser, provideTranslateService, TranslateService } from "@ngx-translate/core";
import { I18nParser } from "@decaf-ts/for-angular";
import EN from "../../i18n/en.json";
import PT from "../../i18n/pt.json";
import type { HookEntriesResponse, HookEntry } from "../../../shared/store";
import { HOOKS_SETTINGS_TRANSPORT } from "../../transport/hooks-settings.transport";
import { DcfHarnessHooksSettingsComponent } from "./harness-hooks-settings.component";

const row: HookEntry = {
  id: "h1",
  event: "PreToolUse",
  matcher: "Bash",
  command: "echo guard",
  timeoutSec: 5,
  dialect: "claude-code",
  enabled: false,
  origin: "imported",
};

const listing = (patch: Partial<HookEntriesResponse> = {}): HookEntriesResponse => ({
  projects: [{ id: "p1", name: "Demo", root: "/tmp/demo" }],
  entries: [row, { ...row, id: "h2", command: "echo on", event: "Stop", enabled: true, origin: "created" }],
  legacy: [
    { candidateId: "c1", harness: "codex", event: "Stop", command: "<b>echo legacy</b>", sourceFile: "/h/.codex/hooks.json" },
  ],
  ...patch,
});

function makeTransport(response: HookEntriesResponse = listing()) {
  return {
    pluginStatus: vi.fn().mockResolvedValue({ enabled: true, config: { enabled: true } }),
    entries: vi.fn().mockResolvedValue(response),
    createHook: vi.fn().mockResolvedValue(row),
    updateHook: vi.fn().mockResolvedValue(row),
    deleteHook: vi.fn().mockResolvedValue({ id: "h1" }),
    importHook: vi.fn().mockResolvedValue(row),
    trust: vi.fn().mockResolvedValue({ trusted: true }),
    saveConfig: vi.fn().mockResolvedValue({ enabled: true }),
    enablePlugin: vi.fn().mockResolvedValue({ enabled: true }),
    sources: vi.fn().mockResolvedValue({ sources: [], commands: [], workspace: "", settings: undefined }),
    untrust: vi.fn(),
  };
}

const fixtures: ComponentFixture<unknown>[] = [];

async function mount(transport = makeTransport()) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: HOOKS_SETTINGS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", EN);
  translate.use("en");
  const fixture = TestBed.createComponent(DcfHarnessHooksSettingsComponent);
  fixtures.push(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 8; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
    }
  };
  const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const click = async (target: HTMLElement | null) => {
    if (!target) throw new Error("missing target");
    (target.querySelector<HTMLElement>("button, input") ?? target).click();
    await settle();
  };
  const type = async (id: string, value: string) => {
    const field = q(id)?.querySelector<HTMLInputElement>("input, textarea");
    if (!field) throw new Error(`missing field ${id}`);
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
  };
  fixture.detectChanges();
  await settle();
  return { fixture, el, transport, q, all, click, type, settle };
}

describe("DcfHarnessHooksSettingsComponent", () => {
  it("names the project settings file select for a screen reader", async () => {
    const view = await mount();
    view.fixture.componentInstance.workspaceId.set("/tmp/demo");
    await view.settle();
    const select = view.q("hooks-file")!;
    expect(select.querySelector('[role="combobox"]')!.getAttribute("aria-label")).toBe("Settings file");
  });

  afterEach(() => {
    for (const fixture of fixtures.splice(0)) fixture.destroy();
  });

  it("lists the user hooks with their facts and the hooks found in other tools", async () => {
    const view = await mount();
    expect(view.all("settings-card-title").map((title) => title.textContent?.trim())).toEqual([
      "Your hooks 2",
      "Found in other tools",
    ]);
    const cards = Array.from(view.el.querySelectorAll<HTMLElement>("ngx-decaf-harness-settings-card"));
    expect(cards).toHaveLength(2);
    for (const card of cards) expect(card.getAttribute("title")).toBeNull();
    const legacyLabel = cards[1].querySelector("section")?.getAttribute("aria-labelledby");
    expect(legacyLabel).toBeTruthy();
    expect(view.el.querySelector(`[id="${legacyLabel}"]`)?.textContent?.trim()).toBe("Found in other tools");
    const [first] = view.all("hooks-row");
    expect(first.textContent).toContain("Event: PreToolUse");
    expect(first.textContent).toContain("Matcher: Bash");
    expect(first.textContent).toContain("Imported");
    expect(first.textContent).toContain("5s");
    expect(first.textContent).toContain("Claude Code");
    // Third-party command strings stay plain text.
    expect(view.q("hooks-legacy-row")?.textContent).toContain("<b>echo legacy</b>");
    expect(view.q("hooks-legacy-row")?.querySelector("b")).toBeNull();
    expect(view.q("hooks-legacy-row")?.textContent).toContain("/h/.codex/hooks.json");
  });

  it("filters by event or command", async () => {
    const view = await mount();
    view.fixture.componentInstance.filter.set("guard");
    await view.settle();
    expect(view.all("hooks-row")).toHaveLength(1);
    expect(view.all("hooks-legacy-row")).toHaveLength(0);
  });

  it("asks before switching on and sends the confirmation", async () => {
    const view = await mount();
    const [off, on] = view.all("hooks-switch");
    await view.click(off);
    expect(view.transport.updateHook).not.toHaveBeenCalled();
    expect(view.q("hooks-confirm")?.textContent).toContain("echo guard");
    expect(view.q("hooks-confirm")?.textContent).toContain("User (global)");
    expect(view.q("hooks-confirm-run")?.querySelector("button")?.disabled).toBe(true);
    expect(off.getAttribute("aria-checked")).toBe("false");
    await view.click(view.q("hooks-acknowledge"));
    await view.click(view.q("hooks-confirm-run"));
    expect(view.transport.updateHook).toHaveBeenCalledWith("h1", { enabled: true, confirmed: true });
    await view.click(on);
    expect(view.transport.updateHook).toHaveBeenLastCalledWith("h2", { enabled: false });
    expect(view.q("hooks-success")?.textContent).toContain("Hook updated.");
  });

  it("shows the error with its code and keeps the switch when the server refuses", async () => {
    const transport = makeTransport();
    transport.updateHook.mockRejectedValue(Object.assign(new Error("boom"), { detail: "notFound" }));
    const view = await mount(transport);
    const on = view.all("hooks-switch")[1];
    await view.click(on);
    expect(view.q("hooks-failure")?.textContent).toContain("The hook could not be found.");
    expect(view.q("hooks-failure")?.textContent).toContain("notFound");
    expect(on.getAttribute("aria-checked")).toBe("true");
  });

  it("imports after the confirmation", async () => {
    const view = await mount();
    await view.click(view.q("hooks-import"));
    expect(view.q("hooks-confirm")?.textContent).toContain("always imported switched off");
    await view.click(view.q("hooks-acknowledge"));
    await view.click(view.q("hooks-confirm-run"));
    expect(view.transport.importHook).toHaveBeenCalledWith({ candidateId: "c1" });
  });

  it("validates the form before saving or confirming", async () => {
    const view = await mount();
    view.fixture.componentInstance.openForm();
    await view.settle();
    await view.click(view.q("hooks-save"));
    expect(view.q("hooks-form")?.textContent).toContain("The command must not be empty.");
    await view.type("hooks-command", "echo new");
    await view.type("hooks-matcher", "(");
    await view.click(view.q("hooks-save"));
    expect(view.q("hooks-form")?.textContent).toContain("not a valid regular expression");
    await view.type("hooks-matcher", "Bash");
    await view.type("hooks-timeout-field", "9x9x9");
    await view.click(view.q("hooks-save"));
    expect(view.q("hooks-form")?.textContent).toContain("between 1 and 600");
    await view.type("hooks-timeout-field", "30");
    await view.click(view.q("hooks-save"));
    expect(view.transport.createHook).toHaveBeenCalledWith(
      expect.objectContaining({ event: "PreToolUse", command: "echo new", matcher: "Bash", timeoutSec: 30, confirmed: false })
    );
  });

  it("confirms before saving an enabled hook", async () => {
    const view = await mount();
    await view.click(view.all("hooks-edit")[1]);
    expect(view.q("hooks-form")?.textContent).toContain("User (global)");
    await view.click(view.q("hooks-save"));
    expect(view.transport.updateHook).not.toHaveBeenCalled();
    await view.click(view.q("hooks-acknowledge"));
    await view.click(view.q("hooks-confirm-run"));
    expect(view.transport.updateHook).toHaveBeenCalledWith(
      "h2",
      expect.objectContaining({ enabled: true, confirmed: true, command: "echo on" })
    );
  });

  it("asks in a dialog showing the command before deleting", async () => {
    const view = await mount();
    document.body.appendChild(view.el);
    view.transport.entries.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(listing({ entries: listing().entries.slice(1) })), 20))
    );
    await view.click(view.all("hooks-delete")[0]);
    expect(view.q("hooks-delete-command")?.textContent).toBe("echo guard");
    expect(view.transport.deleteHook).not.toHaveBeenCalled();
    await view.click(view.q("hooks-delete-run"));
    expect(view.transport.deleteHook).toHaveBeenCalledWith("h1", {});
    // The next row takes the focus, though the list is read again over the network.
    await vi.waitFor(() => {
      view.fixture.detectChanges();
      expect(view.all("hooks-row")).toHaveLength(1);
      expect(document.activeElement).toBe(view.q("hooks-delete")!.querySelector("button"));
    });
    view.el.remove();
  });

  it("shows the trust card of an untrusted project file", async () => {
    const view = await mount(
      makeTransport(
        listing({ projectFile: { sourceId: "harness-project", workspace: "/tmp/demo", sha256: "abc", trusted: false, commands: ["echo repo"] } })
      )
    );
    expect(view.q("hooks-untrusted")?.textContent).toContain("echo repo");
    await view.click(view.q("hooks-trust-project"));
    expect(view.transport.trust).toHaveBeenCalledWith({ workspace: "/tmp/demo", sourceId: "harness-project", sha256: "abc" });
  });

  it("covers the empty, error and switched-off states", async () => {
    const empty = await mount(makeTransport(listing({ entries: [], legacy: [] })));
    expect(empty.q("hooks-empty")?.textContent).toContain("No hooks yet.");
    expect(empty.q("hooks-legacy-empty")).not.toBeNull();

    const broken = makeTransport();
    broken.entries.mockRejectedValueOnce(new Error("down"));
    const failed = await mount(broken);
    expect(failed.q("settings-card-error")?.textContent).toContain("Hooks could not be loaded.");
    await failed.click(failed.q("settings-card-retry"));
    expect(failed.all("hooks-row")).toHaveLength(2);

    const off = makeTransport();
    off.pluginStatus.mockResolvedValue({ enabled: false });
    const view = await mount(off);
    expect(view.transport.entries).not.toHaveBeenCalled();
    await view.click(view.q("hooks-turn-on"));
    expect(view.transport.saveConfig).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }));
    expect(view.transport.enablePlugin).toHaveBeenCalled();
  });

  it("keeps the en and pt texts in step", () => {
    const keys = (value: object, prefix = ""): string[] =>
      Object.entries(value).flatMap(([key, child]) =>
        typeof child === "object" ? keys(child, `${prefix}${key}.`) : [`${prefix}${key}`]
      );
    expect(keys((PT as any).settings.hooks).sort()).toEqual(keys((EN as any).settings.hooks).sort());
  });
});
