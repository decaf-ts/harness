/**
 * @module harness-prompt-studio/ui/components/evaluator-form/spec
 * @summary Evaluator form: the thirteen kinds with only the chosen type's fields; edit version and
 * executed mark; unsaved input asks before closing; a stale save keeps the typed values and
 * reloads the head version as the new base.
 */
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { NavigationCancel, NavigationStart, Router } from "@angular/router";
import { I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { HARNESS_PROVIDERS_API } from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessTextEditorComponent } from "@decaf-ts/harness-core/ui";
import { By } from "@angular/platform-browser";
import { beforeEach, describe, expect, it, vi } from "vitest";
import pluginEn from "../../i18n/en.json";
import type { PromptStudioEvaluatorView } from "../../../shared/contracts";
import {
  fakePromptStudioTransport,
  promptStudioEvaluator,
} from "../../testing/fake-transport";
import { PromptStudioRequestError } from "../../transport/client";
import { PROMPT_STUDIO_TRANSPORT } from "../../transport/token";
import { leavePromptStudioGuard } from "../../services/leave.guard";
import { DcfHarnessEvaluatorFormComponent } from "./evaluator-form.component";

const PROVIDERS = [
  { id: "local", label: "Local", models: ["alpha"] },
  { id: "claude-cli", label: "Claude CLI", models: ["sonnet"], ownTools: true },
];

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

const KIND_NAMES = [
  "Length",
  "Regex",
  "Boolean",
  "Text",
  "Number",
  "JSON",
  "Format",
  "LLM",
  "Time",
  "External",
  "Schema",
  "Cost",
  "Code",
];

const REQUIRED_FIELDS: Record<string, string[]> = {
  length: ["min-op", "min-value", "min-unit", "max-op", "max-value", "max-unit", "exact", "exact-value", "exact-unit"],
  regex: ["pattern", "negate"],
  boolean: ["expected"],
  text: ["mode", "text", "caseSensitive", "negate"],
  number: ["number-value", "min-op", "min-value", "max-op", "max-value"],
  json: ["rootType"],
  format: ["format"],
  judge: ["provider", "model", "rubric", "criterion-0", "weight-0", "add-criterion", "threshold"],
  time: ["max-op", "max-value", "min-op", "min-value", "unit"],
  external: ["url", "timeoutSeconds"],
  schema: ["requiredKeys"],
  cost: ["max-op", "max-value", "currency"],
  code: ["code"],
};

const UNIQUE_FIELDS: Record<string, string> = {
  length: "exact",
  regex: "pattern",
  boolean: "expected",
  text: "caseSensitive",
  number: "number-value",
  json: "rootType",
  format: "format",
  judge: "rubric",
  external: "url",
  schema: "requiredKeys",
  cost: "currency",
  code: "code",
};

describe("DcfHarnessEvaluatorFormComponent", () => {
  let fixture: ComponentFixture<DcfHarnessEvaluatorFormComponent>;
  let transport: ReturnType<typeof fakePromptStudioTransport>;
  let host: HTMLElement;

  const field = (name: string): HTMLElement | null =>
    host.querySelector(`[data-testid="prompt-studio-evaluator-field-${name}"]`);

  const open = (evaluator: PromptStudioEvaluatorView | null = null): void => {
    fixture.componentRef.setInput("promptId", "p1");
    fixture.componentRef.setInput("evaluator", evaluator);
    fixture.componentRef.setInput("open", true);
    fixture.detectChanges();
  };

  const pick = async (name: string, text: string): Promise<void> => {
    field(name)!
      .querySelector<HTMLElement>('[role="combobox"]')!
      .click();
    await vi.waitFor(() => {
      expect(document.querySelector('[role="option"]')).not.toBeNull();
    });
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (entry) => entry.textContent?.trim() === text
    )!;
    option.click();
    fixture.detectChanges();
  };

  const type = (name: string, value: string): void => {
    const input = field(name)!.querySelector<HTMLInputElement>("input")!;
    input.value = value;
    input.dispatchEvent(new Event("input"));
    fixture.detectChanges();
  };

  const close = (): void => {
    fixture.componentRef.setInput("open", false);
    fixture.detectChanges();
  };

  const save = (): HTMLButtonElement =>
    host.querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-save"] button')!;

  const discardDialog = (): Element | null =>
    host.querySelector('[data-testid="prompt-studio-evaluator-discard"] [role="dialog"]');

  const keepEditing = (): HTMLButtonElement =>
    host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-evaluator-keep-editing"] button'
    )!;


  beforeEach(() => {
    document.body.replaceChildren();
    localStorage.clear();
    transport = fakePromptStudioTransport({
      evaluators: {
        p1: [
          promptStudioEvaluator({
            id: "ev-1",
            promptId: "p1",
            configVersion: 4,
            executed: true,
          }),
        ],
      },
    });
    TestBed.configureTestingModule({
      imports: [DcfHarnessEvaluatorFormComponent],
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: HARNESS_PROVIDERS_API, useValue: { aiProviders: async () => PROVIDERS } },
        { provide: PROMPT_STUDIO_TRANSPORT, useValue: transport },
      ],
    });
    translate();
    fixture = TestBed.createComponent(DcfHarnessEvaluatorFormComponent);
    host = fixture.nativeElement as HTMLElement;
  });

  it("[C14] asks name, type and description, offers exactly the thirteen kinds and shows only the chosen type's fields", async () => {
    open();
    expect(field("name")).not.toBeNull();
    expect(field("description")).not.toBeNull();
    expect(field("kind")).not.toBeNull();
    field("kind")!
      .querySelector<HTMLElement>('[role="combobox"]')!
      .click();
    await vi.waitFor(() => {
      expect(document.querySelector('[role="option"]')).not.toBeNull();
    });
    const offers = [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((node) =>
      node.textContent?.trim()
    );
    expect(offers).toEqual(KIND_NAMES);
    expect(offers).toContain("Code");
    document.querySelector<HTMLElement>('[role="option"]')!.click();
    fixture.detectChanges();

    const kinds: Record<string, string> = {
      Length: "length",
      Regex: "regex",
      Boolean: "boolean",
      Text: "text",
      Number: "number",
      JSON: "json",
      Format: "format",
      LLM: "judge",
      Time: "time",
      External: "external",
      Schema: "schema",
      Cost: "cost",
      Code: "code",
    };
    for (const label of KIND_NAMES) {
      await pick("kind", label);
      const kind = kinds[label];
      const required = REQUIRED_FIELDS[kind];
      for (const name of required) {
        expect(field(name), `${label} shows ${name}`).not.toBeNull();
      }
      for (const [other, marker] of Object.entries(UNIQUE_FIELDS)) {
        if (other === kind) continue;
        expect(field(marker), `${label} hides ${other} field ${marker}`).toBeNull();
      }
    }
  });

  it("warns on the code field when the server sandbox cannot isolate the network", async () => {
    transport["codeSandbox"].mockResolvedValue({ bwrap: true, networkIsolated: false });
    open(null);
    await pick("kind", "Code");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(
        host.querySelector('[data-testid="prompt-studio-evaluator-code-network-notice"]')
      ).not.toBeNull();
    });
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-code-network-notice"]')!
        .textContent
    ).toContain("Network is not isolated");
  });

  it("shows no network notice when the sandbox isolates the network", async () => {
    open(null);
    await pick("kind", "Code");
    await vi.waitFor(() => expect(transport["codeSandbox"]).toHaveBeenCalled());
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-code-network-notice"]')
    ).toBeNull();
  });

  it("[C5] choosing Code shows the shared code editor with the starting example of the evaluate function", async () => {
    open(null);
    await pick("kind", "Code");
    const field = host.querySelector('[data-testid="prompt-studio-evaluator-field-code"]');
    expect(field).not.toBeNull();
    const debug = fixture.debugElement.query(By.directive(DcfHarnessTextEditorComponent));
    expect(debug).not.toBeNull();
    const editor = debug.componentInstance as DcfHarnessTextEditorComponent;
    expect(editor.value()).toContain("function evaluate({ output, variables, sent })");
    expect(editor.path()).toBe("evaluate.js");
    editor.valueChange.emit("return output === 'ok';");
    fixture.detectChanges();
    type("name", "Code check");
    save().click();
    await vi.waitFor(() =>
      expect(transport["createEvaluator"]).toHaveBeenLastCalledWith(
        "p1",
        expect.objectContaining({
          name: "Code check",
          kind: "code",
          config: { code: "return output === 'ok';" },
        })
      )
    );
  });

  it("keeps typed code after Keep editing and a cancelled navigation re-binds the editor to it", async () => {
    open(
      promptStudioEvaluator({
        id: "ev-code",
        promptId: "p1",
        kind: "code",
        config: { code: "return true;" },
      })
    );
    const editor = (): DcfHarnessTextEditorComponent =>
      fixture.debugElement.query(By.directive(DcfHarnessTextEditorComponent))
        .componentInstance as DcfHarnessTextEditorComponent;
    expect(editor().value()).toBe("return true;");
    editor().valueChange.emit("return output.length > 2;");
    fixture.detectChanges();
    const reload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(true);
    const router = TestBed.inject(Router) as unknown as {
      _events: { next: (event: unknown) => void };
    };
    router._events.next(new NavigationStart(1, "/studio/prompts"));
    fixture.detectChanges();
    const leaving = leavePromptStudioGuard(
      null as never,
      {} as never,
      {} as never,
      {} as never
    ) as Promise<boolean>;
    fixture.detectChanges();
    keepEditing().click();
    fixture.detectChanges();
    expect(await leaving).toBe(false);
    expect(editor().value()).toBe("return output.length > 2;");
    router._events.next(new NavigationStart(2, "/studio/prompts"));
    fixture.detectChanges();
    router._events.next(new NavigationCancel(2, "/studio/prompts", "another guard"));
    fixture.detectChanges();
    expect(editor().value()).toBe("return output.length > 2;");
  });

  it("[C16] opening an evaluator for edit shows its version and EXECUTED or NOT EXECUTED", () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1", configVersion: 4, executed: true }));
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v4)");
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-executed"]')?.textContent?.trim()
    ).toBe("EXECUTED");

    fixture.componentRef.setInput("open", false);
    fixture.detectChanges();
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1", configVersion: 2, executed: false }));
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v2)");
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-executed"]')?.textContent?.trim()
    ).toBe("NOT EXECUTED");
  });

  it("asks before closing with unsaved input and keeps editing when told", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    const cancel = host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-evaluator-cancel"] button'
    )!;
    cancel.click();
    fixture.detectChanges();
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-discard"] [role="dialog"]')
    ).not.toBeNull();
    host
      .querySelector<HTMLButtonElement>('[data-testid="prompt-studio-evaluator-keep-editing"] button')!
      .click();
    fixture.detectChanges();
    expect((field("name")!.querySelector<HTMLInputElement>("input")!).value).toBe("Changed");
    cancel.click();
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard-confirm"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-body"]')).toBeNull();
  });

  it("refuses a stale save with the head version as the new base and keeps the typed text", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1", configVersion: 4, executed: true }));
    type("name", "Mine");
    // Another tab saves the evaluator first: the head moves to version 2.
    const otherTab = transport["patchEvaluator"] as unknown as (
      id: string,
      body: Record<string, unknown>
    ) => Promise<unknown>;
    await otherTab("ev-1", {
      baseVersion: 4,
      config: { negate: false, mode: "equals", caseSensitive: false, text: "other" },
    });
    const save = host.querySelector<HTMLButtonElement>(
      '[data-testid="prompt-studio-evaluator-save"] button'
    )!;
    save.click();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-testid="prompt-studio-evaluator-form-stale"]')
      ).not.toBeNull()
    );
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v5)");
    expect((field("name")!.querySelector<HTMLInputElement>("input")!).value).toBe("Mine");
    save.click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenLastCalledWith(
        "ev-1",
        expect.objectContaining({ name: "Mine", baseVersion: 5 })
      )
    );
  });

  it("keeps each length bound's own unit when saving and offers one unit per bound", async () => {
    open(
      promptStudioEvaluator({
        id: "ev-1",
        promptId: "p1",
        kind: "length",
        config: {
          min: { op: ">", value: 5, unit: "chars" },
          max: { op: "<", value: 7, unit: "words" },
        },
      })
    );
    type("name", "Mixed units");
    save().click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenLastCalledWith(
        "ev-1",
        expect.objectContaining({
          name: "Mixed units",
          config: {
            min: { op: ">", value: 5, unit: "chars" },
            max: { op: "<", value: 7, unit: "words" },
          },
        })
      )
    );

    close();
    open(null);
    await pick("kind", "Length");
    type("name", "Hello bounds");
    await pick("min-op", "greater than (>)");
    type("min-value", "5");
    await pick("min-unit", "chars");
    await pick("max-op", "less than (<)");
    type("max-value", "7");
    await pick("max-unit", "words");
    save().click();
    await vi.waitFor(() =>
      expect(transport["createEvaluator"]).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({
          name: "Hello bounds",
          kind: "length",
          config: {
            min: { op: ">", value: 5, unit: "chars" },
            max: { op: "<", value: 7, unit: "words" },
          },
        })
      )
    );
  });

  it("keeps the form and typed input after Keep editing from X and from Escape", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-form"] [data-testid="dialog-close"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(discardDialog()).not.toBeNull();
    keepEditing().click();
    fixture.detectChanges();
    expect(discardDialog()).toBeNull();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    expect(discardDialog()).not.toBeNull();
    keepEditing().click();
    fixture.detectChanges();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard-confirm"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(discardDialog()).toBeNull();
  });

  it("keeps editing and cancels a pending navigation when the discard question closes by its X", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-form"] [data-testid="dialog-close"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(discardDialog()).not.toBeNull();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard"] [data-testid="dialog-close"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(discardDialog()).toBeNull();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");

    const leaving = leavePromptStudioGuard(
      null as never,
      {} as never,
      {} as never,
      {} as never
    ) as Promise<boolean>;
    fixture.detectChanges();
    expect(discardDialog()).not.toBeNull();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard"] [data-testid="dialog-close"] button'
      )!
      .click();
    fixture.detectChanges();
    const settled = await Promise.race([
      leaving,
      new Promise<string>((resolve) => setTimeout(() => resolve("pending"), 200)),
    ]);
    expect(settled).toBe(false);
    expect(discardDialog()).toBeNull();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");
  });

  it("re-binds the fields to the draft after a cancelled navigation", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    const router = TestBed.inject(Router) as unknown as {
      _events: { next: (event: unknown) => void };
    };
    router._events.next(new NavigationStart(1, "/studio/prompts"));
    fixture.detectChanges();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("");

    // Keep editing after the Back question re-binds the fields.
    const leaving = leavePromptStudioGuard(
      null as never,
      {} as never,
      {} as never,
      {} as never
    ) as Promise<boolean>;
    fixture.detectChanges();
    keepEditing().click();
    fixture.detectChanges();
    expect(await leaving).toBe(false);
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");

    // A navigation cancelled by someone else re-binds them too.
    router._events.next(new NavigationStart(2, "/studio/prompts"));
    fixture.detectChanges();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("");
    router._events.next(new NavigationCancel(2, "/studio/prompts", "another guard"));
    fixture.detectChanges();
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");
  });

  it("shows translated dialog titles for the discard and delete confirmations", () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-cancel"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(
      host
        .querySelector('[data-testid="prompt-studio-evaluator-discard"] [data-testid="dialog-header"] h2')
        ?.textContent?.trim()
    ).toBe("Discard changes?");
    keepEditing().click();
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-delete"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(
      host
        .querySelector('[data-testid="prompt-studio-evaluator-delete-dialog"] [data-testid="dialog-header"] h2')
        ?.textContent?.trim()
    ).toBe("Delete evaluator");
  });

  it("shows visible labels on the switches of the text, regex and length fields", async () => {
    open(null);
    await pick("kind", "Text");
    expect(field("caseSensitive")?.textContent).toContain("Case sensitive");
    expect(field("negate")?.textContent).toContain("Negate result");
    await pick("kind", "Regex");
    expect(field("negate")?.textContent).toContain("Negate result");
    await pick("kind", "Length");
    expect(field("exact")?.textContent).toContain("Exact");
  });

  it("picks the judge provider and model from the configured providers, never a CLI", async () => {
    open(null);
    await pick("kind", "LLM");
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.componentInstance["chatModels"]().length).toBeGreaterThan(0);
    });
    const trigger = field("model")!.querySelector<HTMLButtonElement>('[data-action="trigger"] button')!;
    trigger.click();
    fixture.detectChanges();
    await vi.waitFor(() => {
      expect(host.querySelector('[data-model-id="alpha"]')).not.toBeNull();
    });
    expect(host.querySelector('[data-model-id="sonnet"]')).toBeNull();
    host.querySelector<HTMLButtonElement>('[data-model-id="alpha"]')!.click();
    fixture.detectChanges();
    type("name", "Local judge");
    type("criterion-0", "clear");
    save().click();
    await vi.waitFor(() =>
      expect(transport["createEvaluator"]).toHaveBeenCalledWith(
        "p1",
        expect.objectContaining({
          name: "Local judge",
          kind: "judge",
          config: expect.objectContaining({
            provider: "local",
            model: "alpha",
            threshold: 4,
          }),
        })
      )
    );
  });

  it("keeps a dirty form on a stale base of an unexecuted evaluator and updates the base", async () => {
    const createEvaluator = transport["createEvaluator"] as unknown as (
      promptId: string,
      body: Record<string, unknown>
    ) => Promise<PromptStudioEvaluatorView>;
    const created = await createEvaluator("p1", {
      name: "Fresh",
      kind: "text",
      config: { negate: false, mode: "contains", caseSensitive: true, text: "hello" },
    });
    open(created);
    type("name", "Mine");
    const otherTab = transport["patchEvaluator"] as unknown as (
      id: string,
      body: Record<string, unknown>
    ) => Promise<PromptStudioEvaluatorView>;
    const changed = await otherTab(created.id, {
      description: "Other tab",
      baseUpdatedAt: created.updatedAt,
    });
    save().click();
    await vi.waitFor(() =>
      expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-stale"]')).not.toBeNull()
    );
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Mine");
    expect(
      host.querySelector('[data-testid="prompt-studio-evaluator-form-version"]')?.textContent
    ).toContain("(v1)");
    save().click();
    await vi.waitFor(() =>
      expect(transport["patchEvaluator"]).toHaveBeenLastCalledWith(
        created.id,
        expect.objectContaining({
          name: "Mine",
          baseVersion: 1,
          baseUpdatedAt: changed.updatedAt,
        })
      )
    );
  });

  it("asks before a browser reload and before a route leaves while the form is dirty", async () => {
    open(promptStudioEvaluator({ id: "ev-1", promptId: "p1" }));
    type("name", "Changed");
    const reload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(reload);
    expect(reload.defaultPrevented).toBe(true);

    const leaving = leavePromptStudioGuard(
      null as never,
      {} as never,
      {} as never,
      {} as never
    ) as Promise<boolean>;
    fixture.detectChanges();
    expect(discardDialog()).not.toBeNull();
    keepEditing().click();
    fixture.detectChanges();
    expect(await leaving).toBe(false);
    expect(field("name")!.querySelector<HTMLInputElement>("input")!.value).toBe("Changed");

    const leavingAgain = leavePromptStudioGuard(
      null as never,
      {} as never,
      {} as never,
      {} as never
    ) as Promise<boolean>;
    fixture.detectChanges();
    host
      .querySelector<HTMLButtonElement>(
        '[data-testid="prompt-studio-evaluator-discard-confirm"] button'
      )!
      .click();
    fixture.detectChanges();
    expect(await leavingAgain).toBe(true);
  });

  it("shows the six-evaluator limit message when creating answers 409", async () => {
    transport["createEvaluator"].mockRejectedValueOnce(
      new PromptStudioRequestError(409, "A prompt keeps at most 6 evaluators")
    );
    open(null);
    await pick("kind", "Text");
    type("name", "Seventh");
    save().click();
    await vi.waitFor(() =>
      expect(
        host.querySelector('[data-testid="prompt-studio-evaluator-form-error"]')?.textContent?.trim()
      ).toBe("A prompt keeps at most six evaluators.")
    );
    expect(host.querySelector('[data-testid="prompt-studio-evaluator-form-stale"]')).toBeNull();
  });
});
