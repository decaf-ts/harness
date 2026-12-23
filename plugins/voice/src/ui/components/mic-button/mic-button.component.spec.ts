import { ComponentFixture, TestBed } from "@angular/core/testing";
import { TranslateModule, TranslateService } from "@ngx-translate/core";
import { HarnessError } from "@decaf-ts/harness/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DcfHarnessComposerInsertService, workspaceComposerMicExpanded } from "@harness/ui";
import { DEFAULT_VOICE_SETTINGS, type VoiceSettings, type VoiceStatusView } from "../../../shared/models/VoiceSettings";
import { fakeBrowser, type FakeBrowser } from "../../helpers/fakes";
import {
  VOICE_SETTINGS_TRANSPORT,
  VOICE_TRANSPORT,
  type VoiceTransport,
} from "../../transport/voice.client";
import { DcfHarnessVoiceMicButtonComponent } from "./mic-button.component";

class FakeTransport implements VoiceTransport {
  statusView: VoiceStatusView = {
    enabled: true,
    backend: "auto",
    resolved: "parakeet",
    engines: [{ id: "parakeet", usable: true }],
    limits: { maxRecordingSeconds: 120, silenceSeconds: 0, noiseGate: 0.01 },
    shortcut: "F8",
  };
  values: Partial<VoiceSettings> = { silenceSeconds: 0 };
  answer: { text: string; engine: string } | Error = { text: "spoken words", engine: "parakeet" };
  /** Holds the answer of a piece until it is called. */
  hold?: Promise<void>;
  readonly pieces: string[] = [];

  status = async () => this.statusView;
  settings = async () => ({ ...DEFAULT_VOICE_SETTINGS, ...this.values }) as VoiceSettings;
  transcribe = async (pcm: string) => {
    this.pieces.push(pcm);
    await this.hold;
    if (this.answer instanceof Error) throw this.answer;
    return this.answer;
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
const tooltip = () => find('[role="tooltip"]')!.textContent!.trim();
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
    transport.values = { silenceSeconds: 0, maxRecordingSeconds: 3, gain: 2 };
    await record();
    expect(browser.gains[0].value).toBe(2);
    expect(bar()).not.toBeNull();
    await tick(3000);
    expect(bar()).toBeNull();
    expect(transport.pieces).toHaveLength(1);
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

    await key("keydown", { code: "F8" });
    await tick(600);
    await key("keyup", { code: "F8" });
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
    await key("keydown", { key: "Escape" });
    release();
    await tick();
    expect(busy()).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("C12 goes on without the focus", async () => {
    await mount();
    await record();
    window.dispatchEvent(new Event("blur"));
    await tick();
    expect(bar()).not.toBeNull();
    expect(stopped()).toBe(false);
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

    // Two parts of three fail, the third comes.
    const spy = vi.spyOn(insert, "insert");
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("pt", { voice: { mic: { missed: "faltaram {{count}}" } } });
    translate.use("pt");
    browser.seconds = 70;
    let calls = 0;
    transport.transcribe = async () => {
      calls += 1;
      if (calls <= 4) throw new HarnessError("no", "VoiceClientError", 503);
      return { text: "rest", engine: "parakeet" };
    };
    await record();
    await stop();
    expect(spy).toHaveBeenCalledWith("rest", undefined);
    expect(tooltip()).toContain("faltaram 2");
  });

  it("C14 says which engine answered", async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("pt", {
      voice: { settings: { backendWhisper: "Whisper local" }, mic: { engine: "transcrito por {{engine}}" } },
    });
    translate.use("pt");
    transport.answer = { text: "x", engine: "whisper" };
    await mount();
    await record();
    await stop();
    expect(tooltip()).toContain("transcrito por Whisper local");
  });

  it("C15 is disabled with a reason", async () => {
    transport.statusView = {
      ...transport.statusView,
      engines: [{ id: "parakeet", usable: false, reason: "voice.engine.noModel" }],
    };
    await mount();
    expect(mic().getAttribute("aria-disabled")).toBe("true");
    expect(tooltip()).toContain("voice.engine.noModel");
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
});
