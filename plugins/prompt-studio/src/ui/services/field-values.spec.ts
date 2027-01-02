/**
 * @module harness-prompt-studio/ui/services/field-values/spec
 * @summary Keeps Prompt Studio form fields bound to their state across cancelled navigations:
 * the library clears its field values on every `NavigationStart`, and the Router the Prompt Studio
 * screens see omits that event so a cancelled Back never blanks the field.
 */
import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import {
  NavigationCancel,
  NavigationStart,
  Router,
  type Event as RouterEvent,
} from "@angular/router";
import { DcfInputFieldComponent, I18nParser } from "@decaf-ts/for-angular";
import {
  TranslateService,
  provideTranslateParser,
  provideTranslateService,
} from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { Subject } from "rxjs";
import { beforeEach, describe, expect, it } from "vitest";
import pluginEn from "../i18n/en.json";
import { promptStudioPrompt } from "../testing/fake-transport";
import type { PromptStudioPromptView } from "../../shared/contracts";
import { DcfHarnessPromptStudioDetailsComponent } from "../components/details/details.component";
import {
  PROMPT_STUDIO_FIELD_VALUE_ROUTER,
  promptStudioFieldValueRouter,
} from "./field-values";

@Component({
  standalone: true,
  imports: [DcfHarnessPromptStudioDetailsComponent, DcfInputFieldComponent],
  providers: [PROMPT_STUDIO_FIELD_VALUE_ROUTER],
  template: `
    <ngx-decaf-harness-prompt-studio-details [prompt]="prompt()" />
    <ngx-decaf-input
      type="text"
      name="field-values-probe"
      label="Probe"
      [value]="probe()"
      data-testid="field-values-probe"
    />
  `,
})
class FieldValuesHostComponent {
  readonly prompt = signal<PromptStudioPromptView | null>(
    promptStudioPrompt({ notes: "Old notes" })
  );
  readonly probe = signal("draft value");
}

function translate(): void {
  const service = TestBed.inject(TranslateService);
  const base = appEn as unknown as { harness?: Record<string, unknown> };
  service.setTranslation("en", {
    ...(appEn as object),
    harness: { ...(base.harness ?? {}), ...pluginEn.harness },
  });
  service.use("en");
}

/** Emits one event through the application Router (its private event subject). */
function emit(event: RouterEvent): void {
  const router = TestBed.inject(Router) as unknown as {
    _events: Subject<RouterEvent>;
  };
  router._events.next(event);
}

describe("Prompt Studio field value router", () => {
  let fixture: ComponentFixture<FieldValuesHostComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [FieldValuesHostComponent],
      providers: [provideTranslateService({ parser: provideTranslateParser(I18nParser) })],
    });
    translate();
    fixture = TestBed.createComponent(FieldValuesHostComponent);
    fixture.detectChanges();
  });

  const notes = (): HTMLTextAreaElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLTextAreaElement>(
      '[data-testid="prompt-studio-notes"] textarea'
    )!;

  const probe = (): HTMLInputElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
      '[data-testid="field-values-probe"] input'
    )!;

  it("keeps the bound fields on screen across a navigation that is cancelled", () => {
    expect(notes().value).toBe("Old notes");
    expect(probe().value).toBe("draft value");

    emit(new NavigationStart(1, "/studio/prompts"));
    fixture.detectChanges();
    expect(notes().value).toBe("Old notes");
    expect(probe().value).toBe("draft value");

    emit(new NavigationCancel(1, "/studio/prompts", "leave guard answered false"));
    fixture.detectChanges();
    expect(notes().value).toBe("Old notes");
    expect(probe().value).toBe("draft value");
  });

  it("omits only NavigationStart and delegates the rest of the Router", () => {
    const subject = new Subject<RouterEvent>();
    const real = {
      url: "/studio/prompts/p1",
      events: subject,
      navigate(path: string): string {
        return `${this.url}${path}`;
      },
    };
    const router = promptStudioFieldValueRouter(real as unknown as Router);
    const received: RouterEvent[] = [];
    router.events.subscribe((event) => received.push(event));
    const cancel = new NavigationCancel(2, "/studio/prompts", "cancelled");
    subject.next(new NavigationStart(2, "/studio/prompts"));
    subject.next(cancel);
    expect(received).toEqual([cancel]);
    expect(router.url).toBe("/studio/prompts/p1");
    expect((router.navigate as unknown as (path: string) => string)("/list")).toBe(
      "/studio/prompts/p1/list"
    );
  });
});
