/**
 * @module harness-agents/ui/components/run/conversation/spec
 * @summary The conversation panel draws messages by role, tool calls and delegation markers, and
 * reads and follows a conversation given by its id.
 */
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { en as appEn } from "@harness/testing/catalogs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HARNESS_PAGE_UPDATES, type HarnessPageUpdates } from "@decaf-ts/harness-core/ui/common";
import { SESSION_UPDATES } from "@decaf-ts/harness/shared";
import pluginEn from "../../i18n/en.json";
import { harnessRoot } from "@harness/testing/harness-ui-testing";
import { AGENTS_TRANSPORT, type AgentsTransport } from "../../transport/agents.transport";
import { DcfHarnessAgentsRunConversationComponent } from "./conversation.component";

const en = { ...(appEn as any), agents: (pluginEn as any).agents };

let fixture: ComponentFixture<DcfHarnessAgentsRunConversationComponent> | undefined;

afterEach(() => {
  fixture?.destroy();
  fixture = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  TestBed.resetTestingModule();
});

function configure(options: {
  events?: unknown[];
  deferred?: Promise<unknown[]>;
  updates?: HarnessPageUpdates;
  transport?: Partial<AgentsTransport>;
} = {}) {
  const sessionEvents = vi.fn(async () => options.events ?? []);
  const transport = {
    sessionEvents,
    ...(options.transport ?? {}),
  } as unknown as AgentsTransport;
  TestBed.configureTestingModule({
    imports: [DcfHarnessAgentsRunConversationComponent],
    providers: [
      provideTranslateService(),
      { provide: AGENTS_TRANSPORT, useValue: transport },
      ...(options.updates
        ? [{ provide: HARNESS_PAGE_UPDATES, useValue: options.updates }]
        : []),
    ],
  });
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", en);
  translate.use("en");
  fixture = TestBed.createComponent(DcfHarnessAgentsRunConversationComponent);
  return { fixture, sessionEvents };
}

function event(seq: number, type: string, payload: Record<string, unknown>, sessionId = "s1") {
  return { id: `${sessionId}:${seq}`, sessionId, seq, type, payload, ts: 1000 + seq };
}

describe("the run conversation panel", () => {
  it("draws a message, a tool call and a delegation marker", () => {
    configure();
    fixture!.componentRef.setInput("transcript", [
      { id: "s:1", kind: "message", role: "user", text: "Summarise" },
      { id: "s:2", kind: "tool-call", name: "shell", text: "ls" },
      { id: "s:3", kind: "delegation", text: "Researcher" },
    ]);
    document.body.appendChild(fixture!.nativeElement);
    fixture!.detectChanges();

    const root = harnessRoot(fixture!);
    expect(root.querySelector('[data-testid="agentic-message"]')?.textContent).toContain("Summarise");
    expect(root.querySelector('[data-testid="agentic-tool-call"]')?.textContent).toContain("shell");
    expect(root.querySelector('[data-testid="agentic-delegation-marker"]')?.textContent).toContain("Researcher");
  });

  it("with no session it draws what it is given, as before", () => {
    const { sessionEvents } = configure();
    fixture!.componentRef.setInput("transcript", [
      { id: "s:1", kind: "message", role: "user", text: "Given" },
    ]);
    fixture!.componentRef.setInput("loading", false);
    document.body.appendChild(fixture!.nativeElement);
    fixture!.detectChanges();
    const root = harnessRoot(fixture!);
    expect(root.querySelector('[data-testid="agentic-message"]')?.textContent).toContain("Given");
    expect(sessionEvents).not.toHaveBeenCalled();
  });

  it("draws the events of the session and follows it", async () => {
    let observed: { name: string; id: string; changed: (data?: unknown) => void } | undefined;
    const stop = vi.fn();
    const updates: HarnessPageUpdates = {
      observe(name, id, changed) {
        observed = { name, id, changed };
        return stop;
      },
    };
    const { sessionEvents } = configure({
      updates,
      events: [
        event(0, "user/message", { content: "Hello there" }),
        event(1, "assistant/message", { message: { content: "General Kenobi" } }),
      ],
    });
    fixture!.componentRef.setInput("sessionId", "s1");
    document.body.appendChild(fixture!.nativeElement);
    fixture!.detectChanges();
    await vi.waitFor(() => {
      fixture!.detectChanges();
      expect(harnessRoot(fixture!).querySelector('[data-testid="agentic-message"]')?.textContent).toContain(
        "Hello there"
      );
    });
    expect(sessionEvents).toHaveBeenCalledWith("s1");
    expect(observed).toMatchObject({ name: SESSION_UPDATES, id: "s1" });
    const root = harnessRoot(fixture!);
    expect(root.textContent).toContain("General Kenobi");

    observed!.changed({
      channel: "session/event",
      data: event(2, "assistant/message", { message: { content: "Followed event" } }),
    });
    fixture!.detectChanges();
    expect(root.textContent).toContain("Followed event");
    // The pieces of text are passed over.
    observed!.changed({
      channel: "llm/stream",
      data: { piece: "Partial text" },
    });
    fixture!.detectChanges();
    expect(root.textContent).not.toContain("Partial text");
    fixture!.destroy();
    fixture = undefined;
    expect(stop).toHaveBeenCalled();
  });

  it("an event that arrives while it reads is drawn once", async () => {
    let resolveRead: (events: unknown[]) => void = () => undefined;
    const read = new Promise<unknown[]>((resolve) => {
      resolveRead = resolve;
    });
    let observed: { changed: (data?: unknown) => void } | undefined;
    const updates: HarnessPageUpdates = {
      observe(_name, _id, changed) {
        observed = { changed };
        return () => undefined;
      },
    };
    configure({
      updates,
      transport: {
        sessionEvents: (() => read) as unknown as AgentsTransport["sessionEvents"],
      },
    });
    fixture!.componentRef.setInput("sessionId", "s1");
    document.body.appendChild(fixture!.nativeElement);
    fixture!.detectChanges();
    // Arrives while the first reading is still in flight.
    observed!.changed({
      channel: "session/event",
      data: event(1, "assistant/message", { message: { content: "Once only" } }),
    });
    observed!.changed({
      channel: "session/event",
      data: event(2, "assistant/message", { message: { content: "After the read" } }),
    });
    resolveRead([
      event(0, "user/message", { content: "Hello" }),
      event(1, "assistant/message", { message: { content: "Once only" } }),
    ]);
    await vi.waitFor(() => {
      fixture!.detectChanges();
      expect(harnessRoot(fixture!).textContent).toContain("After the read");
    });
    const text = harnessRoot(fixture!).textContent ?? "";
    expect(text.split("Once only").length - 1).toBe(1);
    expect(text).toContain("Hello");
  });
});
