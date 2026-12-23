/**
 * @module harness-voice/ui/helpers/dictation.spec
 * @summary The capture on fake browser objects (checks C18, C22, C24, C25).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DictationRun, type DictationOptions, type DictationSettings } from "./dictation";
import { fakeBrowser, type FakeBrowser } from "./fakes";

const settings: DictationSettings = {
  device: "",
  gain: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: true,
  normalize: true,
  language: "auto",
  maxRecordingSeconds: 120,
  silenceSeconds: 1.5,
  noiseGate: 0.01,
};

let browser: FakeBrowser;
let run: DictationRun;

const options = (over: Partial<DictationSettings> = {}, more: Partial<DictationOptions> = {}): DictationOptions => ({
  engine: "whisper",
  settings: { ...settings, ...over },
  transcribe: vi.fn(async () => ({ text: "text", engine: "whisper" })),
  ...more,
});

beforeEach(() => {
  vi.useFakeTimers();
  browser = fakeBrowser();
  run = new DictationRun();
});

afterEach(() => {
  run.cancel();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("DictationRun", () => {
  it("C18 records with the chosen filters", async () => {
    await run.start(options({ gain: 2.5, echoCancellation: true, noiseSuppression: true, autoGainControl: false }));
    expect(browser.getUserMedia).toHaveBeenLastCalledWith({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      video: false,
    });
    expect(browser.gains.at(-1)!.value).toBe(2.5);
    run.cancel();
    await run.start(options({ device: "USB mic" }));
    expect(browser.getUserMedia).toHaveBeenLastCalledWith({
      audio: expect.objectContaining({ deviceId: { exact: "usb" } }),
      video: false,
    });
    run.cancel();
    browser.getUserMedia.mockClear();
    await run.start(options({ device: "gone" }));
    expect(browser.getUserMedia).toHaveBeenCalledOnce();
  });

  it("C22 ends in silence or at the limit", async () => {
    const onEnd = vi.fn();
    browser.level = 0.02;
    await run.start(options({}, { onEnd }));
    await vi.advanceTimersByTimeAsync(5000);
    expect(onEnd).not.toHaveBeenCalled();
    browser.level = 0.005;
    await vi.advanceTimersByTimeAsync(1400);
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(onEnd).toHaveBeenCalledOnce();

    onEnd.mockClear();
    await run.start(options({ silenceSeconds: 0, maxRecordingSeconds: 30 }, { onEnd }));
    await vi.advanceTimersByTimeAsync(29_900);
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("C22 counts the silence of the browser only once it listens, and speech as voice", async () => {
    const onEnd = vi.fn();
    await run.start(options({}, { engine: "browser", onEnd }));
    const speech = browser.speeches.at(-1)!;
    // The permission is still asked.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(onEnd).not.toHaveBeenCalled();
    speech.onstart!();
    await vi.advanceTimersByTimeAsync(1400);
    speech.onspeechstart!();
    await vi.advanceTimersByTimeAsync(1400);
    expect(onEnd).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(onEnd).toHaveBeenCalledOnce();

    onEnd.mockClear();
    await run.start(options({}, { engine: "browser", onEnd }));
    browser.speeches.at(-1)!.onaudiostart!();
    await vi.advanceTimersByTimeAsync(1500);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("C22 goes on when the browser ends by itself, keeping the text, up to a limit", async () => {
    const onEnd = vi.fn();
    await run.start(options({ silenceSeconds: 0 }, { engine: "browser", onEnd }));
    const speech = browser.speeches.at(-1)!;
    speech.onstart!();
    speech.say("bom");
    speech.onend!();
    expect(speech.start).toHaveBeenCalledTimes(2);
    speech.onstart!();
    speech.say("dia");
    expect(run.live()).toBe("bom dia");
    expect(onEnd).not.toHaveBeenCalled();
    // Three times in a row without listening are tried; then it ends.
    for (let turn = 0; turn < 4; turn += 1) speech.onend!();
    expect(speech.start).toHaveBeenCalledTimes(5);
    expect(onEnd).toHaveBeenCalledOnce();
    expect(await run.stop()).toMatchObject({ text: "bom dia" });

    await run.start(options({ silenceSeconds: 0 }, { engine: "browser", onEnd }));
    const refused = browser.speeches.at(-1)!;
    refused.onerror!({ error: "not-allowed" });
    refused.onend!();
    expect(refused.start).toHaveBeenCalledOnce();
    expect(onEnd).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "denied" }));
  });

  it("C22 ends in silence while the browser restarts sooner than the limit", async () => {
    const onEnd = vi.fn();
    await run.start(options({ silenceSeconds: 10 }, { engine: "browser", onEnd }));
    const speech = browser.speeches.at(-1)!;
    speech.onstart!();
    await vi.advanceTimersByTimeAsync(7000);
    speech.onend!();
    speech.onstart!();
    speech.onaudiostart!();
    await vi.advanceTimersByTimeAsync(3000);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("C24 loses only the piece that failed", async () => {
    browser.seconds = 50;
    let call = 0;
    const flaky = vi.fn(async () => {
      call += 1;
      if (call === 2) throw new Error("once");
      return { text: `p${call}`, engine: "whisper" };
    });
    await run.start(options({}, { transcribe: flaky }));
    const whole = await run.stop();
    expect(whole).toEqual({ text: expect.stringMatching(/^p1 p3 p4/), engine: "whisper", missed: 0 });

    call = 0;
    const broken = vi.fn(async () => {
      call += 1;
      if (call === 2 || call === 3) throw new Error("twice");
      return { text: `p${call}`, engine: "whisper" };
    });
    await run.start(options({}, { transcribe: broken }));
    expect(await run.stop()).toEqual({ text: expect.stringMatching(/^p1 p4/), engine: "whisper", missed: 1 });

    const down = vi.fn(async () => Promise.reject(new Error("down")));
    browser.seconds = 1;
    await run.start(options({}, { transcribe: down }));
    await expect(run.stop()).rejects.toMatchObject({ kind: "refused", message: expect.stringContaining("down") });
    expect(down).toHaveBeenCalledTimes(2);
  });

  it("C25 releases the microphone", async () => {
    await run.start(options());
    run.cancel();
    expect(browser.tracks.at(-1)!.stop).toHaveBeenCalled();
    await expect(run.stop()).rejects.toMatchObject({ kind: "cancelled" });

    // With a piece waiting: its answer gives no text.
    let answer: (value: { text: string; engine: string }) => void = () => undefined;
    let aborted: AbortSignal | undefined;
    const slow = vi.fn((_pcm: string, signal: AbortSignal) => {
      aborted = signal;
      return new Promise<{ text: string; engine: string }>((resolve) => (answer = resolve));
    });
    await run.start(options({}, { transcribe: slow }));
    const stopped = expect(run.stop()).rejects.toMatchObject({ kind: "cancelled" });
    await vi.waitFor(() => expect(slow).toHaveBeenCalled());
    run.cancel();
    expect(aborted!.aborted).toBe(true);
    answer({ text: "late", engine: "whisper" });
    await stopped;

    // Cancelled while the permission is asked: the granted tracks are closed.
    const starting = expect(run.start(options())).rejects.toMatchObject({ kind: "cancelled" });
    run.cancel();
    await starting;
    expect(browser.tracks.at(-1)!.stop).toHaveBeenCalled();
    expect(run.phase()).toBe("idle");
  });
});
