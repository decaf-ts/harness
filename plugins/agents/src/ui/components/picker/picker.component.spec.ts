/**
 * @module harness-agents/ui/components/picker/spec
 * @summary The tools and skills windows over the real section: the ticks, the way of the list, a gone name, the search, and the question before losing a change.
 */
import { EnvironmentInjector } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { AgentProfileView } from "@decaf-ts/harness/shared";
import { TranslateService, provideTranslateParser, provideTranslateService } from "@ngx-translate/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import { AGENTS_TRANSPORT } from "../../transport/agents.transport";
import { fakeAgentsTransport } from "../../testing/fake-transport";

const { presentModalConfirm } = vi.hoisted(() => ({ presentModalConfirm: vi.fn() }));
vi.mock("@decaf-ts/for-angular", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@decaf-ts/for-angular");
  return { ...actual, presentModalConfirm };
});


let DcfRendererComponent: (typeof import("@decaf-ts/for-angular"))["DcfRendererComponent"];
let I18nParser: (typeof import("@decaf-ts/for-angular"))["I18nParser"];
let NgxRenderingEngine: (typeof import("@decaf-ts/for-angular"))["NgxRenderingEngine"];
let AgentsLayoutModel: (typeof import("../../layout/AgentsLayoutModel"))["AgentsLayoutModel"];
let en: any;

beforeAll(async () => {
  ({ DcfRendererComponent, I18nParser, NgxRenderingEngine } = await import("@decaf-ts/for-angular"));
  ({ AgentsLayoutModel } = await import("../../layout/AgentsLayoutModel"));
  const app = (await import("@harness/testing/catalogs")).en as any;
  en = { ...app, settings: { ...app.settings, ...pluginEn.settings }, agents: pluginEn.agents };
});

const AGENT: AgentProfileView = {
  id: "a",
  name: "Alpha",
  persona: "You review.",
  model: "",
  toolsMode: "only",
  tools: ["fs_read", "gone_tool"],
  skills: ["review"],
  revision: 1,
  state: "draft",
  createdAt: 0,
  updatedAt: 0,
};

let fixture: ComponentFixture<unknown>;
let rows: AgentProfileView[];
let transport: Record<string, ReturnType<typeof vi.fn>>;

const all = (selector: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(selector)];
const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
const byId = (id: string): HTMLElement | null => find(`[data-testid="${id}"]`);
const button = (id: string): HTMLButtonElement => byId(id)!.querySelector<HTMLButtonElement>("button")!;
const until = (check: () => void): Promise<void> =>
  vi.waitFor(() => {
    fixture.detectChanges();
    check();
  }, 4000);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
  }
  fixture.detectChanges();
};

async function mount(agent: Partial<AgentProfileView> = {}): Promise<void> {
  rows = [{ ...AGENT, ...agent, tools: [...(agent.tools ?? AGENT.tools)], skills: [...(agent.skills ?? AGENT.skills ?? [])] }];
  transport = fakeAgentsTransport(rows, {
    tools: [
      { name: "fs_read", description: "Reads a file" },
      { name: "fs_write", description: "Writes a file" },
      { name: "shell", description: "Runs commands" },
    ],
    skills: [
      { name: "review", description: "Reviews code", source: "builtin", invocation: { modelInvocable: true, userInvocable: true } },
      { name: "deploy", description: "Deploys the release", source: "builtin", invocation: { modelInvocable: true, userInvocable: true } },
    ],
  } as never);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfRendererComponent],
    providers: [
      provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
      provideRouter([]),
      { provide: AGENTS_TRANSPORT, useValue: transport },
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  NgxRenderingEngine.environment = TestBed.inject(EnvironmentInjector);
  fixture = TestBed.createComponent(DcfRendererComponent);
  fixture.componentRef.setInput("model", new AgentsLayoutModel());
  document.body.appendChild(fixture.nativeElement);
  await until(() => expect(byId("agents-open-tools")).not.toBeNull());
  await settle();
}

const tick = async (name: string): Promise<void> => {
  const row = byId(`agents-picker-row-${name}`)!;
  row.querySelector<HTMLElement>('input[type="checkbox"]')!.click();
  await settle();
};

beforeEach(() => {
  document.body.replaceChildren();
  presentModalConfirm.mockReset();
});

afterEach(() => {
  fixture?.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the tools and skills windows", () => {
  it("C54 chooses tools", async () => {
    await mount();
    button("agents-open-tools").click();
    await until(() => expect(byId("agents-picker-row-fs_write")).not.toBeNull());
    // The stored names ticked; a name that no longer exists stays, marked, and can be taken out.
    expect(byId("agents-picker-row-fs_read")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    expect(byId("agents-picker-row-fs_write")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    const gone = byId("agents-picker-row-gone_tool")!;
    expect(gone.getAttribute("data-missing")).toBe("true");
    expect(gone.textContent).toContain("No longer available");
    await tick("gone_tool");
    // The search filters the long list.
    const search = byId("agents-picker-search")!.querySelector<HTMLInputElement>("input")!;
    search.value = "shell";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(byId("agents-picker-row-shell")).not.toBeNull();
    expect(byId("agents-picker-row-fs_read")).toBeNull();
    search.value = "";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    // "Only these" with none is allowed and the row says "No tools".
    await tick("fs_read");
    button("agents-picker-save").click();
    await until(() => expect(transport['update']).toHaveBeenCalledWith("a", { toolsMode: "only", tools: [] }, {}));
    await until(() => expect(byId("agents-picker-modal")?.querySelector('[role="dialog"]')).toBeNull());
    await until(() => expect(byId("agents-tools-value")!.textContent).toContain("No tools"));

    // The three ways, and a save of the way with the ticked list in one PATCH.
    button("agents-open-tools").click();
    await until(() => expect(byId("agents-picker-row-fs_write")).not.toBeNull());
    byId("agents-picker-mode")!.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    const ways = all('[role="option"]').map((entry) => entry.textContent!.trim());
    expect(ways).toEqual(["Every tool", "All, except the ticked", "Only the ticked"]);
    all('[role="option"]').find((entry) => entry.textContent!.trim() === "All, except the ticked")!.click();
    await settle();
    await tick("fs_write");
    button("agents-picker-save").click();
    await until(() => expect(transport['update']).toHaveBeenLastCalledWith("a", { toolsMode: "except", tools: ["fs_write"] }, {}));
    await until(() => expect(byId("agents-picker-modal")?.querySelector('[role="dialog"]')).toBeNull());
    await until(() => expect(byId("agents-tools-value")!.textContent).toContain("All, except 1"));
  });

  it("C56 starts at every tool, draws the way, and narrows the list in one save", async () => {
    await mount({ toolsMode: "all", tools: [] });
    button("agents-open-tools").click();
    // The way is drawn although nothing may be ticked yet; only the search, the list and the count go away.
    await until(() => expect(byId("agents-picker-mode")).not.toBeNull());
    expect(byId("agents-picker-mode")!.textContent).toContain("Every tool");
    expect(byId("agents-picker-search")).toBeNull();
    expect(byId("agents-picker-list")).toBeNull();
    expect(byId("agents-picker-count")).toBeNull();
    expect(byId("agents-picker-modal")!.textContent).toContain("every tool");
    byId("agents-picker-mode")!.querySelector<HTMLElement>('[role="combobox"]')!.click();
    await settle();
    all('[role="option"]').find((entry) => entry.textContent!.trim() === "Only the ticked")!.click();
    await until(() => expect(byId("agents-picker-row-fs_write")).not.toBeNull());
    expect(byId("agents-picker-search")).not.toBeNull();
    expect(byId("agents-picker-count")).not.toBeNull();
    await tick("fs_write");
    button("agents-picker-save").click();
    await until(() => expect(transport['update']).toHaveBeenCalledWith("a", { toolsMode: "only", tools: ["fs_write"] }, {}));
  });

  it("C55 chooses skills", async () => {
    await mount();
    button("agents-open-skills").click();
    await until(() => expect(byId("agents-picker-row-deploy")).not.toBeNull());
    expect(byId("agents-picker-modal")!.textContent).toContain("None ticked: it may use all.");
    expect(byId("agents-picker-row-deploy")!.textContent).toContain("Deploys the release");
    expect(byId("agents-picker-row-review")!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    await tick("review");
    await tick("deploy");
    button("agents-picker-save").click();
    await until(() => expect(transport['update']).toHaveBeenCalledWith("a", { skills: ["deploy"] }, {}));
    await until(() => expect(byId("agents-picker-modal")?.querySelector('[role="dialog"]')).toBeNull());
    await until(() => expect(byId("agents-skills-value")!.textContent).toContain("1 chosen"));

    // None chosen reads "Every skill".
    button("agents-open-skills").click();
    await until(() => expect(byId("agents-picker-row-deploy")).not.toBeNull());
    await tick("deploy");
    button("agents-picker-save").click();
    await until(() => expect(transport['update']).toHaveBeenLastCalledWith("a", { skills: [] }, {}));
    await until(() => expect(byId("agents-picker-modal")?.querySelector('[role="dialog"]')).toBeNull());
    await until(() => expect(byId("agents-skills-value")!.textContent).toContain("Every skill"));
  });

  it("C60 asks before it loses a change", async () => {
    await mount();
    const answer = (role: string) =>
      presentModalConfirm.mockResolvedValueOnce({
        present: vi.fn(async () => undefined),
        onDidDismiss: async () => ({ role }),
      } as never);
    button("agents-open-tools").click();
    await until(() => expect(byId("agents-picker-row-fs_write")).not.toBeNull());
    await tick("fs_write");

    // The close button asks; an answer that stays reopens the window.
    answer("cancel");
    button("modal-close").click();
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(1));
    await until(() => expect(byId("agents-picker-row-fs_write")).not.toBeNull());

    // Escape asks too.
    answer("cancel");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(2));
    await settle();

    // The mask asks and, accepted, the window closes and the focus goes back to the button that opened it.
    answer("confirm");
    const overlay = find<HTMLElement>("[popover]")!;
    overlay.click();
    await until(() => expect(presentModalConfirm).toHaveBeenCalledTimes(3));
    await until(() => expect(byId("agents-picker-row-fs_write")).toBeNull());
    await until(() => expect(document.activeElement).toBe(button("agents-open-tools")));
    expect(transport['update']).not.toHaveBeenCalled();

    // Cancel does not ask.
    button("agents-open-tools").click();
    await until(() => expect(byId("agents-picker-row-fs_write")).not.toBeNull());
    await tick("fs_write");
    button("agents-picker-cancel").click();
    await until(() => expect(byId("agents-picker-row-fs_write")).toBeNull());
    expect(presentModalConfirm).toHaveBeenCalledTimes(3);
    await until(() => expect(document.activeElement).toBe(button("agents-open-tools")));
  });
});
