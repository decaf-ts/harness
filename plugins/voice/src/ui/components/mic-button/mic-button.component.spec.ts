import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TranslateModule } from "@ngx-translate/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DcfHarnessComposerInsertService } from "@harness/ui";
import type { VoiceStatusView } from "../../../shared/models/VoiceSettings";
import { VOICE_TRANSPORT, type VoiceTransport } from "../../transport/voice.client";
import { DcfHarnessVoiceMicButtonComponent } from "./mic-button.component";

/** The status the fake transport answers, changed by the running test. */
let mockStatus: VoiceStatusView;

/** The fields of the status the button does not read. */
const UNREAD = {
  resolved: "native" as const,
  engines: [],
  limits: { maxRecordingSeconds: 29, silenceSeconds: 1.5, noiseGate: 0.01 },
};

function statusOf(overrides: Partial<VoiceStatusView> = {}): VoiceStatusView {
  return {
    ...UNREAD,
    enabled: true,
    backend: "native",
    shortcut: "F8",
    phase: "idle",
    engineAvailable: true,
    recording: null,
    hasPendingText: false,
    recordingId: null,
    ...overrides,
  };
}

/** Sequence of the recording ids the shared fake server hands out. */
let recordingSequence = 0;

/**
 * The transport of the tests: one fake server shared by every instance (the module
 * `mockStatus`), a log of the routes per instance, and a failure knob. The transitions mirror
 * the real service: a start refuses while a recording or a pending text holds the seat, a
 * stop consumes the recording or the pending text once, a stale id refuses.
 */
class FakeTransport implements VoiceTransport {
  readonly routes: string[] = [];
  stopText = "spoken words";
  /** When set, the next start/stop/cancel rejects with this message. */
  fail: string | null = null;
  /** The phase a start lands in: `preparing` when the model is being downloaded. */
  startPhase: VoiceStatusView["phase"] = "recording";

  async status(): Promise<VoiceStatusView> {
    this.routes.push("status");
    return mockStatus;
  }

  async start(): Promise<VoiceStatusView> {
    this.routes.push("start");
    if (this.fail) throw new HarnessError(this.fail, "VoiceClientError", 409);
    if (mockStatus.phase !== "idle" || mockStatus.hasPendingText) {
      throw new HarnessError("A recording is already in progress", "VoiceClientError", 409);
    }
    mockStatus = {
      ...mockStatus,
      phase: this.startPhase,
      hasPendingText: false,
      recordingId: `rec-${(recordingSequence += 1)}`,
      recording: this.startPhase === "recording" ? { startedAt: Date.now(), maxSeconds: 29 } : null,
    };
    return mockStatus;
  }

  async stop(id?: string): Promise<string> {
    this.routes.push("stop");
    if (this.fail) throw new HarnessError(this.fail, "VoiceClientError", 500);
    if (id && mockStatus.recordingId !== id) {
      throw new HarnessError(`The recording "${id}" is not the present one`, "VoiceClientError", 409);
    }
    mockStatus = {
      ...mockStatus,
      phase: "idle",
      recording: null,
      hasPendingText: false,
      recordingId: null,
    };
    return this.stopText;
  }

  /** The server answered the cap: the recording is gone, its text waits for a stop. */
  limitReached(): void {
    mockStatus = { ...mockStatus, phase: "idle", recording: null, hasPendingText: true };
  }

  async cancel(): Promise<void> {
    this.routes.push("cancel");
    if (this.fail) throw new HarnessError(this.fail, "VoiceClientError", 500);
    mockStatus = { ...mockStatus, phase: "idle", recording: null, recordingId: null };
  }
}

let transport: FakeTransport;
let fixture: ComponentFixture<DcfHarnessVoiceMicButtonComponent> | null = null;

async function mount(): Promise<ComponentFixture<DcfHarnessVoiceMicButtonComponent>> {
  const created = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
  created.detectChanges();
  // The first poll answers, so the phase is known.
  await vi.advanceTimersByTimeAsync(1000);
  created.detectChanges();
  return created;
}

function button(created: ComponentFixture<DcfHarnessVoiceMicButtonComponent>): HTMLButtonElement {
  return created.nativeElement.querySelector('[data-testid="chat-mic-button"] button') as HTMLButtonElement;
}

function tooltip(created: ComponentFixture<DcfHarnessVoiceMicButtonComponent>): string {
  return (created.nativeElement.querySelector('[role="tooltip"]') as HTMLElement).textContent!.trim();
}

function called(route: string): boolean {
  return transport.routes.some((asked) => asked === route);
}

async function press(key: string, init: KeyboardEventInit = {}): Promise<void> {
  document.dispatchEvent(new KeyboardEvent("keydown", { code: key, ...init }));
  document.dispatchEvent(new KeyboardEvent("keyup", { code: key, ...init }));
  await vi.advanceTimersByTimeAsync(0);
  fixture!.detectChanges();
}

describe("the voice mic button", () => {
  let insert: DcfHarnessComposerInsertService;

  beforeEach(async () => {
    vi.useFakeTimers();
    mockStatus = statusOf();
    transport = new FakeTransport();
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), DcfHarnessVoiceMicButtonComponent],
      providers: [{ provide: VOICE_TRANSPORT, useValue: transport }],
    }).compileComponents();
    insert = TestBed.inject(DcfHarnessComposerInsertService);
  });

  afterEach(async () => {
    if (fixture) {
      fixture.destroy();
      fixture = null;
    }
    vi.useRealTimers();
  });

  it("renders the usable button with its phase, and polls the status", async () => {
    fixture = await mount();
    expect(button(fixture).hasAttribute("aria-disabled")).toBe(false);
    expect(tooltip(fixture)).toBe("voice.mic.idle");
    const polls = transport.routes.filter((route) => route === "status").length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(transport.routes.filter((route) => route === "status").length).toBeGreaterThan(polls);
  });

  it("a click starts from the status the server gives at boot, with nothing recorded before", async () => {
    // The answer of GET /voice/status right after the plugin is attached, with ffmpeg present.
    mockStatus = {
      ...UNREAD,
      enabled: true,
      backend: "native",
      shortcut: "F8",
      phase: "idle",
      engineAvailable: true,
      detail: "ffmpeg found.",
      recording: null,
      hasPendingText: false,
      recordingId: null,
    };
    fixture = await mount();
    expect(button(fixture).getAttribute("aria-disabled")).not.toBe("true");
    expect(button(fixture).disabled).toBe(false);
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    expect(called("start")).toBe(true);
  });

  it("starts on a click and shows the recording state", async () => {
    fixture = await mount();
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("start")).toBe(true);
    expect(button(fixture).getAttribute("aria-pressed")).toBe("true");
    expect(tooltip(fixture)).toBe("voice.mic.recording");
  });

  it("stops on the next click and puts the transcript at the caret", async () => {
    fixture = await mount();
    const spy = vi.spyOn(insert, "insert");
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    mockStatus = statusOf({ phase: "recording", recording: { startedAt: 1, maxSeconds: 29 }, recordingId: mockStatus.recordingId });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("stop")).toBe(true);
    expect(spy).toHaveBeenCalledWith("spoken words");
  });

  it("shows preparing while the model is prepared, and keeps the button disabled", async () => {
    mockStatus = statusOf({ phase: "preparing" });
    fixture = await mount();
    expect(tooltip(fixture)).toBe("voice.mic.preparing");
    expect(button(fixture).hasAttribute("aria-disabled")).toBe(true);
  });

  it("is disabled with the reason while dictation is off", async () => {
    mockStatus = statusOf({ enabled: false });
    fixture = await mount();
    expect(tooltip(fixture)).toBe("voice.mic.off");
    expect(button(fixture).hasAttribute("aria-disabled")).toBe(true);
    expect(button(fixture).getAttribute("aria-pressed")).not.toBe("true");
  });

  it("is disabled with the reason when the engine is unavailable", async () => {
    mockStatus = statusOf({ engineAvailable: false, detail: "ffmpeg is missing" });
    fixture = await mount();
    expect(tooltip(fixture)).toContain("voice.mic.off");
    expect(button(fixture).hasAttribute("aria-disabled")).toBe(true);
  });

  it("shows the failure reason in the tooltip after a refused start", async () => {
    transport.fail = "A recording is already in progress";
    fixture = await mount();
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(tooltip(fixture)).toContain("voice.mic.error");
    expect(tooltip(fixture)).toContain("A recording is already in progress");
  });

  it("the key starts and a second key ends the recording, and repeat is ignored", async () => {
    fixture = await mount();
    await press("F8");
    expect(called("start")).toBe(true);
    mockStatus = statusOf({ phase: "recording", recording: { startedAt: 1, maxSeconds: 29 }, recordingId: mockStatus.recordingId });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    // A held key fires repeated keydowns: none of them ends the recording.
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8", repeat: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(called("stop")).toBe(false);
    await press("F8");
    expect(called("stop")).toBe(true);
  });

  it("a key held down records until it is let go", async () => {
    fixture = await mount();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(600);
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("stop")).toBe(true);
  });

  it("a quick release keeps the recording, so the next press ends it", async () => {
    fixture = await mount();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(100);
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(called("stop")).toBe(false);
    mockStatus = statusOf({ phase: "recording", recording: { startedAt: 1, maxSeconds: 29 }, recordingId: mockStatus.recordingId });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    await press("F8");
    expect(called("stop")).toBe(true);
  });

  it("escape cancels the recording this component started", async () => {
    fixture = await mount();
    await press("F8");
    // The press settled the start (the fake answers preparing or recording): the poll catches up.
    mockStatus = statusOf({ phase: "recording", recording: { startedAt: 1, maxSeconds: 29 }, recordingId: mockStatus.recordingId });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(tooltip(fixture)).toBe("voice.mic.recording");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("cancel")).toBe(true);
  });

  it("a key released while it is preparing cancels the pending start", async () => {
    transport.startPhase = "preparing";
    fixture = await mount();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(600);
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("cancel")).toBe(true);
    // The cancel reached the server: no recording opens without the key down.
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(tooltip(fixture)).not.toBe("voice.mic.recording");
  });

  it("a short tap during preparing still records", async () => {
    transport.startPhase = "preparing";
    fixture = await mount();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(100);
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("cancel")).toBe(false);
    // The prepare settles into the recording the tap asked for.
    mockStatus = statusOf({ phase: "recording", recording: { startedAt: Date.now(), maxSeconds: 29 }, recordingId: mockStatus.recordingId });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(tooltip(fixture)).toBe("voice.mic.recording");
    expect(called("cancel")).toBe(false);
  });

  it("losing the window while it is preparing cancels the pending start", async () => {
    transport.startPhase = "preparing";
    fixture = await mount();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(600);
    window.dispatchEvent(new Event("blur"));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("cancel")).toBe(true);
  });

  it("losing the window clears the key held", async () => {
    fixture = await mount();
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(600);
    window.dispatchEvent(new Event("blur"));
    // The key is gone with the window: a late keyup of a cleared hold ends nothing.
    document.dispatchEvent(new KeyboardEvent("keyup", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("stop")).toBe(false);
  });

  it("ignores its own key events, so the click is the only start from the button", async () => {
    fixture = await mount();
    button(fixture).focus();
    button(fixture).dispatchEvent(new KeyboardEvent("keydown", { code: "F8", bubbles: true }));
    await vi.advanceTimersByTimeAsync(0);
    expect(called("start")).toBe(false);
  });

  it("escape leaves the key to an open dialog, menu or popup", async () => {
    mockStatus = statusOf({ phase: "recording", recording: { startedAt: 1, maxSeconds: 29 } });
    fixture = await mount();
    const surface = document.createElement("div");
    surface.setAttribute("role", "dialog");
    document.body.appendChild(surface);
    try {
      const event = new KeyboardEvent("keydown", { key: "Escape", code: "Escape" });
      document.dispatchEvent(event);
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(called("cancel")).toBe(false);
      expect(event.defaultPrevented).toBe(false);
    } finally {
      surface.remove();
    }
  });

  it("escape does nothing while idle and lets the event go on", async () => {
    fixture = await mount();
    const event = new KeyboardEvent("keydown", { key: "Escape", code: "Escape" });
    document.dispatchEvent(event);
    await vi.advanceTimersByTimeAsync(0);
    expect(called("cancel")).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });

  it("a key down with ctrl, alt, shift or meta is not the shortcut", async () => {
    fixture = await mount();
    for (const modifier of ["ctrlKey", "altKey", "shiftKey", "metaKey"] as const) {
      document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8", [modifier]: true }));
    }
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("start")).toBe(false);
  });

  it("two tabs: only the one that started delivers the cap text, once, with no error in the other", async () => {
    const spy = vi.spyOn(insert, "insert");
    fixture = await mount();
    const owner = fixture;
    button(owner).click();
    await vi.advanceTimersByTimeAsync(0);
    owner.detectChanges();
    const other = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    other.detectChanges();
    await vi.advanceTimersByTimeAsync(1000);
    other.detectChanges();
    // The other tab sees the live recording as busy and asks for nothing.
    expect(
      (other.nativeElement.querySelector('[data-testid="chat-mic-button"] button') as HTMLButtonElement).hasAttribute("aria-disabled")
    ).toBe(true);
    transport.limitReached();
    await vi.advanceTimersByTimeAsync(1000);
    owner.detectChanges();
    other.detectChanges();
    expect(transport.routes.filter((route) => route === "stop")).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith("spoken words");
    expect((other.nativeElement.querySelector('[role="tooltip"]') as HTMLElement).textContent).not.toContain("voice.mic.error");
  });

  it("two tabs: when the other tab polls first, the text still lands in the one that started", async () => {
    const spy = vi.spyOn(insert, "insert");
    // The other tab mounts first, so its poll answers before the owner's.
    const other = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    other.detectChanges();
    fixture = await mount();
    const owner = fixture;
    button(owner).click();
    await vi.advanceTimersByTimeAsync(0);
    owner.detectChanges();
    transport.limitReached();
    await vi.advanceTimersByTimeAsync(1000);
    owner.detectChanges();
    other.detectChanges();
    expect(transport.routes.filter((route) => route === "stop")).toHaveLength(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((other.nativeElement.querySelector('[role="tooltip"]') as HTMLElement).textContent).not.toContain("voice.mic.error");
  });

  it("a refused start claims nothing, and a pending text of another tab waits for a press", async () => {
    const spy = vi.spyOn(insert, "insert");
    transport.fail = "The engine cannot record on this machine";
    fixture = await mount();
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(tooltip(fixture)).toContain("voice.mic.error");
    transport.fail = null;
    // The cap of another tab's recording: this component delivers nothing by itself.
    mockStatus = statusOf({ hasPendingText: true, recordingId: "rec-other-tab" });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(called("stop")).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    // The first press takes it.
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("stop")).toBe(true);
    expect(spy).toHaveBeenCalledWith("spoken words");
  });

  it("a recording of another tab shows busy, sends nothing, and ends without an error here", async () => {
    fixture = await mount();
    mockStatus = statusOf({
      phase: "recording",
      recording: { startedAt: Date.now(), maxSeconds: 29 },
      recordingId: "rec-another-tab",
    });
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(tooltip(fixture)).toBe("voice.mic.busy");
    expect(button(fixture).hasAttribute("aria-disabled")).toBe(true);
    // Clicks and the shortcut key ask for nothing.
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    document.dispatchEvent(new KeyboardEvent("keydown", { code: "F8" }));
    await vi.advanceTimersByTimeAsync(0);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape" }));
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("stop")).toBe(false);
    expect(called("cancel")).toBe(false);
    // It ends with no error shown here.
    transport.limitReached();
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(called("stop")).toBe(false);
    expect(tooltip(fixture)).not.toContain("voice.mic.error");
  });

  it("delivers the text by itself when the recording it drew ends by the limit", async () => {
    const spy = vi.spyOn(insert, "insert");
    fixture = await mount();
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    transport.limitReached();
    await vi.advanceTimersByTimeAsync(1000);
    fixture.detectChanges();
    expect(called("stop")).toBe(true);
    expect(spy).toHaveBeenCalledWith("spoken words");
    expect(transport.routes.filter((route) => route === "stop")).toHaveLength(1);
    expect(tooltip(fixture)).not.toContain("voice.mic.error");
  });

  it("a press while a text is pending delivers it instead of starting", async () => {
    const spy = vi.spyOn(insert, "insert");
    mockStatus = statusOf({ hasPendingText: true });
    fixture = await mount();
    // A fresh component drew no recording: the pending text waits for the press.
    await vi.advanceTimersByTimeAsync(1000);
    expect(called("stop")).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    button(fixture).click();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    expect(called("stop")).toBe(true);
    expect(called("start")).toBe(false);
    expect(spy).toHaveBeenCalledWith("spoken words");
  });

  it("a key press while a text is pending delivers it instead of starting", async () => {
    const spy = vi.spyOn(insert, "insert");
    mockStatus = statusOf({ hasPendingText: true });
    fixture = await mount();
    await press("F8");
    expect(called("stop")).toBe(true);
    expect(called("start")).toBe(false);
    expect(spy).toHaveBeenCalledWith("spoken words");
  });
});
