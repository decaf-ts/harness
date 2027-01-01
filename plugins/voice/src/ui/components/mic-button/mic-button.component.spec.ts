import { ComponentFixture, TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { TranslateModule, TranslateService } from "@ngx-translate/core";
import { getNgxToast } from "@decaf-ts/for-angular";
import { HarnessError } from "@decaf-ts/harness/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessComposerInsertService, workspaceComposerMicExpanded } from "@decaf-ts/harness-core/ui/common";
import { DEFAULT_VOICE_SETTINGS, type VoiceSettings, type VoiceStatusView } from "../../../shared/models/VoiceSettings";
import { fakeBrowser, type FakeBrowser } from "../../helpers/fakes";
import { languageName } from "../../helpers/format";
import { VoiceRecorder } from "../../helpers/recorder";
import {
  VOICE_SETTINGS_TRANSPORT,
  VOICE_TRANSPORT,
  VoiceControlError,
  type VoiceControlCallOptions,
  type VoiceControlResolution,
  type VoiceTransport,
} from "../../transport/voice.client";
import { DcfHarnessVoiceSettingsService } from "../../services/settings.service";
import { DcfHarnessVoiceMicButtonComponent } from "./mic-button.component";

class FakeTransport implements VoiceTransport {
  statusView: VoiceStatusView = {
    enabled: true,
    backend: "parakeet",
    resolved: "parakeet",
    engines: [{ id: "parakeet", usable: true }],
    limits: { silenceSeconds: 0, noiseGate: 0.01 },
    shortcut: "F8",
    shortcutMode: "toggle",
  };
  values: Partial<VoiceSettings> = { silenceSeconds: 0 };
  answer: { text: string; engine: string } | Error = { text: "spoken words", engine: "parakeet" };
  /** Holds the answer of a piece until it is called. */
  hold?: Promise<void>;
  readonly pieces: Int16Array[] = [];
  controlResolution: VoiceControlResolution | null | Error = null;
  controlResult: unknown | Error = undefined;
  readonly resolveCalls: Array<{ utterance: string; options?: VoiceControlCallOptions }> = [];
  readonly executeCalls: Array<{
    resolution: VoiceControlResolution;
    options?: VoiceControlCallOptions;
  }> = [];

  status = async () => this.statusView;
  settings = async () => ({ ...DEFAULT_VOICE_SETTINGS, ...this.values }) as VoiceSettings;
  transcribe = async (samples: Int16Array) => {
    this.pieces.push(samples);
    await this.hold;
    if (this.answer instanceof Error) throw this.answer;
    return this.answer;
  };
  resolveControl = async (utterance: string, options?: VoiceControlCallOptions) => {
    this.resolveCalls.push({ utterance, ...(options !== undefined ? { options } : {}) });
    if (this.controlResolution instanceof Error) throw this.controlResolution;
    return this.controlResolution;
  };
  executeControl = async (
    resolution: VoiceControlResolution,
    options?: VoiceControlCallOptions
  ) => {
    this.executeCalls.push({ resolution, ...(options !== undefined ? { options } : {}) });
    if (this.controlResult instanceof Error) throw this.controlResult;
    return this.controlResult;
  };
}

let transport: FakeTransport;
let browser: FakeBrowser;
let fixture: ComponentFixture<DcfHarnessVoiceMicButtonComponent>;
let insert: DcfHarnessComposerInsertService;

const tick = async (ms = 0) => {
  await vi.advanceTimersByTimeAsync(ms);
  fixture.detectChanges();
};
const find = <T extends Element = HTMLElement>(selector: string) =>
  fixture.nativeElement.querySelector(selector) as T | null;
const mic = () => find<HTMLButtonElement>('[data-testid="chat-mic-button"] button')!;
const tooltip = () => {
  find('.dcf-tooltip-parent')!.dispatchEvent(new MouseEvent('mouseenter'));
  return find('.dcf-tooltip')!.textContent!.trim();
};
const live = () => find('[role="status"]')!.textContent!.trim();
const bar = () => find('[data-testid="voice-capture-bar"]');
const busy = () => find('[data-testid="voice-mic-busy"]');
const stopped = () => browser.tracks.every((track) => track.stop.mock.calls.length > 0);

async function mount() {
  fixture = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
  fixture.detectChanges();
  await tick();
}

async function record() {
  mic().click();
  await tick();
}

async function stop() {
  find('[data-testid="voice-capture-stop"] button')!.click();
  await tick();
}

async function key(type: "keydown" | "keyup", init: KeyboardEventInit) {
  const event = new KeyboardEvent(type, { cancelable: true, ...init });
  document.dispatchEvent(event);
  await tick();
  return event;
}

function controlTranslations() {
  const translate = TestBed.inject(TranslateService);
  translate.setTranslation("en", {
    "voice.control.executed": "Control: {{op}} done",
    "voice.control.approvalRequired": "Approval required for {{op}}: {{reason}}",
    "voice.control.refused": "Control refused: {{reason}}",
  });
  translate.use("en");
}

function stubToast() {
  const toast = getNgxToast();
  const success = vi.spyOn(toast, "success").mockResolvedValue(undefined);
  const warn = vi.spyOn(toast, "warn").mockResolvedValue(undefined as never);
  const error = vi.spyOn(toast, "error").mockResolvedValue(undefined as never);
  return {
    success,
    warn,
    error,
    restore: () => {
      success.mockRestore();
      warn.mockRestore();
      error.mockRestore();
    },
  };
}

describe("the voice mic button", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    browser = fakeBrowser();
    transport = new FakeTransport();
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), DcfHarnessVoiceMicButtonComponent],
      providers: [
        { provide: VOICE_TRANSPORT, useValue: transport },
        { provide: VOICE_SETTINGS_TRANSPORT, useValue: transport },
        provideRouter([{ path: "**", children: [] }]),
      ],
    }).compileComponents();
    insert = TestBed.inject(DcfHarnessComposerInsertService);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("C3 says the state in words", async () => {
    let release!: () => void;
    transport.hold = new Promise<void>((resolve) => (release = resolve));
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => undefined }));
    await mount();
    await record();
    expect(live()).toBe("voice.mic.live");
    await stop();
    expect(live()).toBe("voice.mic.transcribing");
    expect(fixture.nativeElement.querySelectorAll("[data-pulse]")).toHaveLength(0);
    expect(fixture.nativeElement.innerHTML).not.toContain("animate-");
    release();
    await tick();
  });

  it("C4 shows that it is transcribing", async () => {
    let release!: () => void;
    transport.hold = new Promise<void>((resolve) => (release = resolve));
    await mount();
    await record();
    expect(workspaceComposerMicExpanded()).toBe(true);
    bar()!.click();
    await tick();
    expect(bar()).toBeNull();
    expect(workspaceComposerMicExpanded()).toBe(false);
    expect(busy()!.querySelectorAll("i")).toHaveLength(4);
    expect(busy()!.querySelectorAll("[data-pulse]")).toHaveLength(4);
    release();
    await tick();
    expect(busy()).toBeNull();
  });

  it("C8 an empty text changes nothing", async () => {
    const spy = vi.spyOn(insert, "insert");
    transport.answer = { text: "", engine: "parakeet" };
    await mount();
    await record();
    await stop();
    expect(spy).not.toHaveBeenCalled();
    expect(find('[data-testid="voice-mic-insert"]')).toBeNull();
  });

  it("C9 uses the settings of the moment", async () => {
    await mount();
    transport.statusView = {
      ...transport.statusView,
      resolved: "whisper",
      engines: [{ id: "whisper", usable: true }],
    };
    transport.values = { silenceSeconds: 3, gain: 2 };
    browser.level = 0;
    await record();
    expect(browser.gains[0].value).toBe(2);
    expect(bar()).not.toBeNull();
    await tick(3100);
    expect(bar()).toBeNull();
    expect(transport.pieces).toHaveLength(1);
  });

  it("only the focused microphone listens to its key", async () => {
    await mount();
    fixture.componentRef.setInput("focused", false);
    await tick();
    expect((await key("keydown", { code: "F8" })).defaultPrevented).toBe(false);
    await key("keyup", { code: "F8" });
    expect(bar()).toBeNull();

    fixture.componentRef.setInput("focused", true);
    await tick();
    await key("keydown", { code: "F8" });
    await key("keyup", { code: "F8" });
    expect(bar()).not.toBeNull();
    // A second button of the page, drawn and gone, leaves the row to the one that records.
    const other = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    other.componentRef.setInput("focused", false);
    other.detectChanges();
    await tick();
    expect(workspaceComposerMicExpanded()).toBe(true);
    other.destroy();
    expect(workspaceComposerMicExpanded()).toBe(true);
  });

  it("ends the dictation when its chat loses the focus, and does not take the keyboard back", async () => {
    await mount();
    await record();
    find('[data-testid="voice-capture-stop"] button')!.focus();
    fixture.componentRef.setInput("focused", false);
    await tick();
    expect(bar()).toBeNull();
    expect(stopped()).toBe(true);
    expect(workspaceComposerMicExpanded()).toBe(false);
    expect(fixture.nativeElement.contains(document.activeElement)).toBe(false);
  });

  it("opens no microphone when the focus leaves while it is being asked for", async () => {
    await mount();
    let answer!: () => void;
    const settings = transport.settings.bind(transport);
    vi.spyOn(transport, "settings").mockImplementation(async () => {
      await new Promise<void>((resolve) => (answer = resolve));
      return settings();
    });
    await record();
    fixture.componentRef.setInput("focused", false);
    await tick();
    answer();
    await tick();
    expect(bar()).toBeNull();
    expect(stopped()).toBe(true);
  });

  it("a button drawn with the focus clears the row a page kept behind left", async () => {
    await mount();
    await record();
    // The page behind is out of change detection: only the new button can write.
    const other = TestBed.createComponent(DcfHarnessVoiceMicButtonComponent);
    other.detectChanges();
    expect(workspaceComposerMicExpanded()).toBe(false);
    other.destroy();
  });

  it("ends the dictation when its page goes behind another", async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl("/workspace/a");
    await mount();
    await record();
    await router.navigateByUrl("/workspace/a?sessionId=s1");
    await tick();
    expect(bar()).not.toBeNull();

    await router.navigateByUrl("/home");
    // At once, with no change detection of the page left.
    expect(stopped()).toBe(true);
    expect(workspaceComposerMicExpanded()).toBe(false);
    await tick();
    expect(bar()).toBeNull();
    expect(transport.pieces).toHaveLength(0);
  });

  it("C10 the key works tapped and held", async () => {
    await mount();
    await key("keydown", { code: "F8", ctrlKey: true });
    expect(bar()).toBeNull();
    await key("keydown", { code: "F8" });
    await key("keyup", { code: "F8" });
    expect(bar()).not.toBeNull();
    await key("keydown", { code: "F8", repeat: true });
    expect(bar()).not.toBeNull();
    await key("keydown", { code: "F8" });
    await key("keyup", { code: "F8" });
    expect(bar()).toBeNull();

    // Holding the key changes nothing: the next press stops.
    await key("keydown", { code: "F8" });
    await tick(600);
    await key("keyup", { code: "F8" });
    expect(bar()).not.toBeNull();
    await key("keydown", { code: "F8" });
    expect(bar()).toBeNull();
    expect(transport.pieces).toHaveLength(2);
  });

  it("C11 cancels without a text", async () => {
    const spy = vi.spyOn(insert, "insert");
    await mount();
    await record();
    const dialog = document.body.appendChild(document.createElement("dialog"));
    dialog.setAttribute("open", "");
    expect((await key("keydown", { key: "Escape" })).defaultPrevented).toBe(false);
    expect(bar()).not.toBeNull();
    dialog.remove();
    await key("keydown", { key: "Escape" });
    expect(bar()).toBeNull();
    expect(stopped()).toBe(true);
    expect(transport.pieces).toHaveLength(0);

    await record();
    find('[data-testid="voice-capture-cancel"] button')!.click();
    await tick();
    expect(bar()).toBeNull();
    expect(stopped()).toBe(true);

    // With a piece waiting for its text.
    let release!: () => void;
    transport.hold = new Promise<void>((resolve) => (release = resolve));
    await record();
    await stop();
    expect(transport.pieces).toHaveLength(1);
    // Escape does not end a transcription.
    expect((await key("keydown", { key: "Escape" })).defaultPrevented).toBe(false);
    release();
    await tick();
    expect(busy()).toBeNull();
    expect(spy).toHaveBeenCalledOnce();
  });

  it("C12 is cancelled when the window loses the focus", async () => {
    await mount();
    await record();
    window.dispatchEvent(new Event("blur"));
    await tick();
    expect(bar()).toBeNull();
    expect(stopped()).toBe(true);
    expect(transport.pieces).toHaveLength(0);
  });

  it("C13 says why it failed", async () => {
    await mount();
    browser.getUserMedia.mockRejectedValueOnce({ name: "NotAllowedError" });
    await record();
    expect(tooltip()).toContain("voice.capture.denied");
    expect(mic().getAttribute("aria-label")).toContain("voice.capture.denied");
    expect(mic().hasAttribute("aria-disabled")).toBe(false);

    transport.answer = new HarnessError("The engine does not load", "VoiceClientError", 503);
    await record();
    await stop();
    expect(tooltip()).toContain("voice.capture.refused");
    expect(mic().hasAttribute("aria-disabled")).toBe(false);
  });

  const failure = () => new HarnessError("voice.engine.failed:parakeet:no cactus", "VoiceClientError", 503);

  it("P8 says why the engine failed while the status is still being asked", async () => {
    await mount();
    transport.answer = failure();
    await record();
    transport.status = () => new Promise<VoiceStatusView>(() => undefined);
    await stop();
    expect(tooltip()).toContain("voice.engine.failed");
  });

  it("P8 keeps the sentence of a failed engine when the status request fails", async () => {
    await mount();
    transport.answer = failure();
    await record();
    transport.status = () => Promise.reject(new Error("offline"));
    await stop();
    await tick(5000);
    expect(tooltip()).toContain("voice.engine.failed");
  });

  it("P8 an answer asked before the failure does not drop its sentence", async () => {
    await mount();
    transport.answer = failure();
    await record();
    let late!: (status: VoiceStatusView) => void;
    transport.status = () => new Promise<VoiceStatusView>((resolve) => (late = resolve));
    TestBed.inject(DcfHarnessVoiceSettingsService).installs.update((count) => count + 1);
    await tick();
    transport.status = () => Promise.reject(new Error("offline"));
    await stop();
    late(transport.statusView);
    await tick();
    expect(tooltip()).toContain("voice.engine.failed");
    expect(live()).toContain("voice.engine.failed");
  });

  it("P8 drops the sentence of a failed engine once it can be used again", async () => {
    await mount();
    transport.answer = failure();
    await record();
    transport.statusView = { ...transport.statusView, resolved: "browser", fallback: "voice.engine.unavailable" };
    await stop();
    expect(tooltip()).toContain("voice.engine.failed");

    // A saved change: the status is asked again and has no fallback.
    transport.statusView = { ...transport.statusView, resolved: "parakeet", fallback: undefined };
    TestBed.inject(DcfHarnessVoiceSettingsService).installs.update((count) => count + 1);
    await tick();
    expect(tooltip()).toBe("voice.mic.idle");
    expect(live()).toBe("");
  });

  it("C15 is disabled with a reason", async () => {
    transport.statusView = { ...transport.statusView, enabled: false };
    await mount();
    expect(mic().getAttribute("aria-disabled")).toBe("true");
    expect(tooltip()).toContain("voice.mic.off");
    mic().click();
    await key("keydown", { code: "F8" });
    expect(browser.getUserMedia).not.toHaveBeenCalled();
  });

  it("C16 releases the microphone when it goes away", async () => {
    await mount();
    await record();
    expect(workspaceComposerMicExpanded()).toBe(true);
    fixture.destroy();
    expect(stopped()).toBe(true);
    expect(workspaceComposerMicExpanded()).toBe(false);
  });

  it("keeps the text of another conversation and offers to insert it here", async () => {
    const spy = vi.spyOn(insert, "insert").mockReturnValueOnce(false);
    await mount();
    await record();
    await stop();
    const here = find('[data-testid="voice-mic-insert"] button')!;
    expect(here.textContent).toContain("voice.mic.insertHere");
    here.click();
    await tick();
    expect(spy).toHaveBeenLastCalledWith("spoken words", undefined);
    expect(find('[data-testid="voice-mic-insert"]')).toBeNull();
  });

  const hide = async (hidden: boolean) => {
    Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await tick();
  };
  const level = () =>
    Math.max(
      ...Array.from(fixture.nativeElement.querySelectorAll("line") as NodeListOf<SVGLineElement>, (line) =>
        Math.round(Number(line.getAttribute("y2")) - Number(line.getAttribute("y1")))
      )
    );
  const browserEngine = () =>
    (transport.statusView = {
      ...transport.statusView,
      resolved: "browser",
      engines: [{ id: "browser", usable: true }],
    });
  const hold = () => (transport.statusView = { ...transport.statusView, shortcutMode: "hold" });
  const press = () => key("keydown", { code: "F8" });
  const letGo = () => key("keyup", { code: "F8" });
  const cancelButton = () => find('[data-testid="voice-capture-cancel"] button')!;

  it("M11 moves the bars with the engine of the browser", async () => {
    browserEngine();
    transport.values = { silenceSeconds: 0, device: "USB mic", gain: 1 };
    browser.level = 0.2;
    await mount();
    await record();
    // Only for the level, on the system default, before the recognition listens.
    expect(browser.getUserMedia).toHaveBeenCalledOnce();
    expect(browser.getUserMedia.mock.calls[0][0].audio).not.toHaveProperty("deviceId");
    expect(browser.getUserMedia.mock.invocationCallOrder[0]).toBeLessThan(
      browser.speeches[0].start.mock.invocationCallOrder[0]
    );
    await tick(100);
    expect(level()).toBe(36);
    browser.level = 0;
    await tick(100 * 80);
    expect(level()).toBe(2);
    cancelButton().click();
    await tick();

    // A denied permission starts no recognition.
    const recognitions = browser.speeches.length;
    browser.getUserMedia.mockRejectedValueOnce({ name: "NotAllowedError" });
    await record();
    expect(bar()).toBeNull();
    expect(browser.speeches).toHaveLength(recognitions);
    expect(tooltip()).toContain("voice.capture.denied");

    // A browser without recognition is asked for no microphone.
    const calls = browser.getUserMedia.mock.calls.length;
    const recognition = (globalThis as { SpeechRecognition?: unknown }).SpeechRecognition;
    vi.stubGlobal("SpeechRecognition", undefined);
    await record();
    expect(tooltip()).toContain("voice.capture.noRecognition");
    expect(browser.getUserMedia).toHaveBeenCalledTimes(calls);
    vi.stubGlobal("SpeechRecognition", recognition);

    browser.getUserMedia.mockRejectedValueOnce({ name: "NotReadableError" });
    await record();
    expect(bar()).not.toBeNull();
    expect(browser.speeches.at(-1)!.start).toHaveBeenCalled();
    await tick(100);
    expect(level()).toBe(2);
  });

  it("M12 shows the busy bars until the text arrives", async () => {
    let release!: () => void;
    const ways: [Partial<VoiceSettings>, () => Promise<unknown>][] = [
      [{}, () => stop()],
      [
        {},
        async () => {
          bar()!.click();
          await tick();
        },
      ],
      [{}, () => press()],
      [{ silenceSeconds: 1 }, () => tick(1100)],
      [{}, () => tick(600_000)],
    ];
    await mount();
    for (const [values, end] of ways) {
      transport.values = { silenceSeconds: 0, ...values };
      transport.hold = new Promise<void>((resolve) => (release = resolve));
      await record();
      expect(bar()).not.toBeNull();
      browser.level = 0;
      await end();
      expect(bar()).toBeNull();
      expect(workspaceComposerMicExpanded()).toBe(false);
      expect(busy()!.querySelectorAll("i")).toHaveLength(4);
      release();
      await tick();
      expect(busy()).toBeNull();
      expect(mic()).not.toBeNull();
      browser.level = 0.2;
    }
    expect(transport.pieces.length).toBeGreaterThanOrEqual(ways.length);
  });

  it("M14 cancels only a recording", async () => {
    const spy = vi.spyOn(insert, "insert");
    let sessionId = "";
    vi.spyOn(insert, "captureInsertion").mockImplementation(() => ({ sessionId, start: 0, end: 0, draft: "" }) as never);
    const open = (next: string) => async () => {
      sessionId = next;
      fixture.componentRef.setInput("sessionId", next);
      await tick();
    };
    await mount();
    const ways = [
      async () => {
        cancelButton().click();
        await tick();
      },
      () => key("keydown", { key: "Escape" }),
      async () => {
        window.dispatchEvent(new Event("blur"));
        await tick();
      },
      () => hide(true),
      open("another"),
    ];
    try {
      for (const way of ways) {
        await record();
        expect(bar()).not.toBeNull();
        await way();
        expect(bar()).toBeNull();
        expect(stopped()).toBe(true);
        expect(busy()).toBeNull();
        await hide(false);
      }
      expect(transport.pieces).toHaveLength(0);

      // While the permission is asked, leaving the window ends nothing.
      const give = browser.holdPermission();
      await record();
      window.dispatchEvent(new Event("blur"));
      await hide(true);
      await hide(false);
      await key("keydown", { key: "Escape" });
      give();
      await tick();
      expect(bar()).not.toBeNull();

      // None of them ends a transcription.
      let release!: () => void;
      transport.hold = new Promise<void>((resolve) => (release = resolve));
      await stop();
      for (const way of [ways[1], ways[2], ways[3], open("third")]) await way();
      expect(busy()).not.toBeNull();
      release();
      await tick();
      expect(spy).toHaveBeenCalledOnce();
    } finally {
      await hide(false);
    }
  });

  it("M15 starts and stops by press", async () => {
    await mount();
    await press();
    await letGo();
    expect(bar()).not.toBeNull();
    await press();
    await letGo();
    expect(bar()).toBeNull();
    await press();
    await tick(2000);
    await letGo();
    expect(bar()).not.toBeNull();
    expect(transport.pieces).toHaveLength(1);
  });

  it("M16 records while the key is held", async () => {
    hold();
    await mount();
    await press();
    await key("keydown", { code: "F8", repeat: true });
    expect(bar()).not.toBeNull();
    expect(browser.tracks).toHaveLength(1);
    await letGo();
    expect(bar()).toBeNull();
    expect(transport.pieces).toHaveLength(1);

    const give = browser.holdPermission();
    await press();
    await letGo();
    give();
    await tick();
    expect(bar()).toBeNull();
    expect(stopped()).toBe(true);
    expect(transport.pieces).toHaveLength(1);

    // The button of the chat presses to start and to stop, whatever the way of the key.
    await record();
    await letGo();
    expect(bar()).not.toBeNull();
    await stop();
    expect(transport.pieces).toHaveLength(2);
  });

  it("M17 records with the default microphone when the chosen one is gone", async () => {
    transport.values = { silenceSeconds: 0, device: "Gone mic" };
    await mount();
    await record();
    expect(bar()).not.toBeNull();
    expect(browser.getUserMedia).toHaveBeenCalledOnce();
    expect(browser.getUserMedia.mock.calls[0][0].audio).not.toHaveProperty("deviceId");
    await stop();
    expect(transport.pieces).toHaveLength(1);
  });

  it("M18 says why it failed and tries again", async () => {
    await mount();
    for (const [fail, text] of [
      [async () => browser.getUserMedia.mockRejectedValueOnce({ name: "NotAllowedError" }), "voice.capture.denied"],
      [async () => undefined, "voice.capture.interrupted"],
    ] as const) {
      await fail();
      await record();
      if (text.endsWith("interrupted")) {
        browser.tracks.at(-1)!.end();
        await tick();
      }
      expect(bar()).toBeNull();
      expect(tooltip()).toContain(text);
      expect(mic().hasAttribute("aria-disabled")).toBe(false);
      const calls = browser.getUserMedia.mock.calls.length;
      await record();
      expect(browser.getUserMedia.mock.calls.length).toBe(calls + 1);
      expect(bar()).not.toBeNull();
      cancelButton().click();
      await tick();
    }
  });

  it("S7 names the language chosen in the tooltip", async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", {
      "voice.engine.usingBrowser": "{{reason}}",
      "voice.engine.noLanguage": "no {{language}}",
    });
    translate.use("en");
    transport.statusView = { ...transport.statusView, resolved: "browser", fallback: "voice.engine.noLanguage" };
    transport.values = { silenceSeconds: 0, language: "it" };
    await mount();
    expect(tooltip()).toContain("no Italian");
  });

  it("S6 names a language of any tag and never throws", () => {
    expect(languageName("zh", "zh_Hant_TW")).toBe(new Intl.DisplayNames("zh-Hant-TW", { type: "language" }).of("zh"));
    expect(languageName("x", "en")).toBe("x");
  });

  it("M19 listens in the language of the application", async () => {
    browserEngine();
    TestBed.inject(TranslateService).use("de");
    await mount();
    await record();
    expect(browser.speeches.at(-1)!.lang).toBe("de");
    cancelButton().click();
    await tick();
    transport.values = { silenceSeconds: 0, language: "fr" };
    await record();
    expect(browser.speeches.at(-1)!.lang).toBe("fr");
  });

  it("M20 leaves no microphone open", async () => {
    const ways = [
      () => stop(),
      () => press(),
      async () => {
        cancelButton().click();
        await tick();
      },
      () => key("keydown", { key: "Escape" }),
      async () => {
        window.dispatchEvent(new Event("blur"));
        await tick();
      },
      () => tick(600_000),
      async () => {
        browser.tracks.at(-1)!.end();
        await tick();
      },
      async () => fixture.destroy(),
    ];
    for (const engine of ["parakeet", "browser"] as const) {
      if (engine === "browser") browserEngine();
      transport.values = { silenceSeconds: 0, device: "USB mic" };
      for (const way of ways) {
        await mount();
        const before = browser.tracks.length;
        await record();
        expect(browser.tracks.length).toBeGreaterThan(before);
        // A level track that is taken away does not end the recognition of the browser.
        const lost = engine === "browser" && way === ways[6];
        await way();
        if (lost) {
          cancelButton().click();
          await tick();
        }
        expect(stopped()).toBe(true);
        fixture.destroy();
      }
    }
    // A recognition that fails releases the level microphone too.
    await mount();
    await record();
    browser.speeches.at(-1)!.onerror!({ error: "network" });
    browser.speeches.at(-1)!.onend!();
    await tick();
    expect(stopped()).toBe(true);
  });

  it("M23 applies the filters and the normalization", async () => {
    await mount();
    for (const filters of [
      { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
    ]) {
      // A switch changed between two recordings holds for the second, on the same chat.
      transport.values = { silenceSeconds: 0, gain: 2.5, ...filters };
      await record();
      expect(browser.getUserMedia).toHaveBeenLastCalledWith({ audio: filters, video: false });
      expect(browser.gains.at(-1)!.value).toBe(2.5);
      cancelButton().click();
      await tick();
    }
    const peakAfter = async (sample: number, normalize: boolean) => {
      browser.sample = sample;
      const recorder = new VoiceRecorder();
      await recorder.start({ ...DEFAULT_VOICE_SETTINGS, normalize }, () => undefined);
      const samples = await recorder.stop(1);
      return Math.round((Math.max(...samples.subarray(0, 100)) / 32767) * 100) / 100;
    };
    for (const [peak, raised] of [
      [0.05, 0.4],
      [0.25, 0.9],
      [0.6, 0.6],
      [0, 0],
    ]) {
      expect(await peakAfter(peak, true)).toBe(raised);
      expect(await peakAfter(peak, false)).toBe(peak);
    }
  });

  const controlResolution: VoiceControlResolution = {
    surface: "ui",
    op: "ui.targets",
    args: { kinds: ["forms", "actions"] },
    channel: "voice",
  };

  it("executes a resolved control command once and does not insert its text", async () => {
    const toast = stubToast();
    try {
      controlTranslations();
      const insertSpy = vi.spyOn(insert, "insert");
      transport.controlResolution = controlResolution;
      transport.controlResult = {
        attached: true,
        panels: [],
        routes: [],
        forms: [{ id: "settings.form:1" }],
        actions: [],
      };
      await mount();
      await record();
      await stop();

      expect(transport.resolveCalls).toEqual([
        { utterance: "spoken words", options: {} },
      ]);
      expect(transport.executeCalls).toHaveLength(1);
      expect(transport.executeCalls[0]).toEqual({
        resolution: controlResolution,
        options: {},
      });
      expect(insertSpy).not.toHaveBeenCalled();
      expect(live()).toContain("Control: ui.targets done");
      expect(find('[data-testid="voice-control-notice"]')!.textContent).toContain(
        "Control: ui.targets done"
      );
      expect(toast.success).toHaveBeenCalledOnce();
      expect(toast.warn).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    } finally {
      toast.restore();
    }
  });

  it("keeps dictation when no control phrase matches and inserts at the caret", async () => {
    const insertSpy = vi.spyOn(insert, "insert");
    transport.controlResolution = null;
    await mount();
    await record();
    await stop();

    expect(transport.resolveCalls).toHaveLength(1);
    expect(transport.executeCalls).toHaveLength(0);
    expect(insertSpy).toHaveBeenCalledWith("spoken words", undefined);
    expect(find('[data-testid="voice-control-notice"]')).toBeNull();
    expect(live()).toBe("");
  });

  it("falls back to dictation when the resolver transport fails", async () => {
    const insertSpy = vi.spyOn(insert, "insert");
    transport.controlResolution = new VoiceControlError(
      "CAPABILITY_UNAVAILABLE",
      "The control server did not answer",
      undefined,
      503
    );
    await mount();
    await record();
    await stop();

    expect(transport.resolveCalls).toHaveLength(1);
    expect(transport.executeCalls).toHaveLength(0);
    expect(insertSpy).toHaveBeenCalledWith("spoken words", undefined);
    expect(find('[data-testid="voice-control-notice"]')).toBeNull();
  });

  it("shows a refusal for a policy-denied control and does not insert", async () => {
    const toast = stubToast();
    try {
      controlTranslations();
      const insertSpy = vi.spyOn(insert, "insert");
      transport.controlResolution = controlResolution;
      transport.controlResult = new VoiceControlError(
        "POLICY_DENIED",
        "policy denied the operation",
        { reasonCode: "EXPLICIT_DENY" }
      );
      await mount();
      await record();
      await stop();

      expect(transport.resolveCalls).toHaveLength(1);
      expect(transport.executeCalls).toHaveLength(1);
      expect(insertSpy).not.toHaveBeenCalled();
      expect(live()).toContain("Control refused: policy denied the operation");
      expect(find('[data-testid="voice-control-notice"]')!.textContent).toContain(
        "Control refused: policy denied the operation"
      );
      expect(toast.error).toHaveBeenCalledOnce();
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.warn).not.toHaveBeenCalled();
    } finally {
      toast.restore();
    }
  });

  it("shows approval UX when the control requires approval and does not insert", async () => {
    const toast = stubToast();
    try {
      controlTranslations();
      const insertSpy = vi.spyOn(insert, "insert");
      transport.controlResolution = controlResolution;
      transport.controlResult = new VoiceControlError(
        "APPROVAL_REQUIRED",
        "human approval is required",
        { surface: "ui", op: "ui.form.submit" }
      );
      await mount();
      await record();
      await stop();

      expect(transport.resolveCalls).toHaveLength(1);
      expect(transport.executeCalls).toHaveLength(1);
      expect(insertSpy).not.toHaveBeenCalled();
      expect(live()).toContain(
        "Approval required for ui.targets: human approval is required"
      );
      expect(find('[data-testid="voice-control-notice"]')!.textContent).toContain(
        "Approval required for ui.targets: human approval is required"
      );
      expect(toast.warn).toHaveBeenCalledOnce();
      expect(toast.success).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    } finally {
      toast.restore();
    }
  });
});
