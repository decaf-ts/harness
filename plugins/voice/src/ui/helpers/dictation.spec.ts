/**
 * @module harness-voice/ui/helpers/dictation.spec
 * @summary The capture on fake browser objects (checks C18, C22, C25 of voice; N5, N8 of voice 5b).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceClient } from "../transport/voice.client";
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

  it("C22 ends in silence", async () => {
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
  });

  it("N8 ends a forgotten recording at 600 seconds", async () => {
    const transcribe = vi.fn<DictationOptions["transcribe"]>(async () => ({ text: "text", engine: "whisper" }));
    for (const engine of ["whisper", "browser"] as const) {
      const onEnd = vi.fn();
      await run.start(options({ silenceSeconds: 0 }, { engine, onEnd, transcribe }));
      await vi.advanceTimersByTimeAsync(599_900);
      expect(onEnd).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(100);
      expect(onEnd).toHaveBeenCalledOnce();
      run.cancel();
    }
    browser.seconds = 700;
    await run.start(options({ silenceSeconds: 0 }, { transcribe }));
    await run.stop();
    expect(transcribe.mock.calls[0][0]).toHaveLength(600 * 16_000);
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

  it("N5 sends the whole recording once", async () => {
    browser.seconds = 65;
    for (const engine of ["native", "whisper", "parakeet", "remote"] as const) {
      const transcribe = vi.fn<DictationOptions["transcribe"]>(async () => ({ text: "tudo", engine }));
      await run.start(options({}, { engine, transcribe }));
      expect(await run.stop()).toEqual({ text: "tudo", engine });
      expect(transcribe).toHaveBeenCalledOnce();
      expect(transcribe.mock.calls[0][0]).toHaveLength(65 * 16_000);
    }

    let calls = 0;
    const flaky = vi.fn<DictationOptions["transcribe"]>(async () => {
      if (++calls === 1) throw new Error("once");
      return { text: "again", engine: "whisper" };
    });
    await run.start(options({}, { transcribe: flaky }));
    expect((await run.stop()).text).toBe("again");
    expect(flaky).toHaveBeenCalledTimes(2);
    expect(flaky.mock.calls[1][0]).toBe(flaky.mock.calls[0][0]);

    const down = vi.fn(async () => Promise.reject(new Error("down")));
    await run.start(options({}, { transcribe: down }));
    await expect(run.stop()).rejects.toMatchObject({ kind: "refused", message: expect.stringContaining("down") });
    expect(down).toHaveBeenCalledTimes(2);

    const unused = vi.fn(async () => ({ text: "", engine: "browser" }));
    await run.start(options({}, { engine: "browser", transcribe: unused }));
    await run.stop();
    expect(unused).not.toHaveBeenCalled();

    // On the wire: the samples as they are, with the token of the other calls.
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response('{"text":"a","engine":"whisper"}'));
    const client = new VoiceClient({ baseUrl: "http://h", token: "t", fetchImpl });
    await client.transcribe(Int16Array.from([1, -2]));
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("http://h/voice/transcriptions");
    expect(init!.headers).toMatchObject({ "content-type": "application/octet-stream", Authorization: "Bearer t" });
    expect([...(init!.body as Uint8Array)]).toEqual([1, 0, 254, 255]);
  });

  it("C25 releases the microphone", async () => {
    await run.start(options());
    run.cancel();
    expect(browser.tracks.at(-1)!.stop).toHaveBeenCalled();
    await expect(run.stop()).rejects.toMatchObject({ kind: "cancelled" });

    // With a piece waiting: its answer gives no text.
    let answer: (value: { text: string; engine: string }) => void = () => undefined;
    let aborted: AbortSignal | undefined;
    const slow = vi.fn((_samples: Int16Array, signal: AbortSignal) => {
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
