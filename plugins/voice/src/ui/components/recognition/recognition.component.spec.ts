/**
 * @module harness-voice/ui/components/recognition/recognition.component.spec
 * @summary The fields of the recognition: which ones show, what each one saves and what was refused.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { server } from "../../helpers/fakes";
import { DcfHarnessVoiceRecognitionComponent } from "./recognition.component";

afterEach(() => vi.unstubAllGlobals());

const draw = (settings: object = {}, api = server()) => {
  api.set(settings);
  return drawCard(DcfHarnessVoiceRecognitionComponent, { api });
};

describe("DcfHarnessVoiceRecognitionComponent", () => {
  it("shows the fields of the remote server only for that engine", async () => {
    const { field, store, until } = await draw();
    const remote = (): boolean[] => ["endpoint", "credential", "model"].map((name) => field(name) !== null);
    expect(remote()).toEqual([false, false, false]);
    await store.save({ backend: "remote" });
    await until(() => expect(remote()).toEqual([true, true, true]));
    expect(field("model")!.value).toBe("whisper-1");
  });

  it("saves only the field that changed, and nothing when it did not", async () => {
    const { api, type, settle } = await draw({ backend: "remote" });
    type("endpoint", "http://localhost:8080");
    await settle();
    type("keywords", "decaf, harness");
    await settle();
    type("silenceSeconds", "3");
    await settle();
    type("silenceSeconds", "3");
    await settle();
    expect(api.save.mock.calls).toEqual([
      [{ endpoint: "http://localhost:8080" }],
      [{ keywords: "decaf, harness" }],
      [{ silenceSeconds: 3 }],
    ]);
  });

  it("puts the saved number back when it is emptied", async () => {
    const { api, field, type, settle } = await draw();
    type("noiseGate", "");
    await settle();
    expect(field("noiseGate")!.value).toBe("0.01");
    expect(api.save).not.toHaveBeenCalled();
  });

  it("keeps a refused value with the reason, until it is emptied", async () => {
    const { api, alerts, field, type, settle, until } = await draw();
    api.save.mockRejectedValueOnce(new Error("[VoiceClientError][400] silenceSeconds must be from 0 to 30"));
    type("silenceSeconds", "99");
    await until(() => expect(alerts()).toEqual(["silenceSeconds must be from 0 to 30"]));
    expect(field("silenceSeconds")!.value).toBe("99");
    type("silenceSeconds", "");
    await settle();
    expect(alerts()).toEqual([]);
    expect(field("silenceSeconds")!.value).toBe("1.5");
  });

  it("says that the browser takes the place of the engine, and which language it does not know", async () => {
    const api = server();
    api.resolved = "browser";
    api.fallback = "voice.engine.noForOs";
    const { id, text, store, until } = await draw({ language: "pt" }, api);
    await until(() =>
      expect(text(id("voice-backend-fallback"))).toBe("The recording package is not installed. Using the recognition of the browser.")
    );
    expect(text(id("voice-language-warning"))).toBe("Does not work in Portuguese");
    api.resolved = api.fallback = "";
    await store.save({ backend: "whisper" });
    await until(() => expect(id("voice-backend-fallback")).toBeNull());
    expect(id("voice-language-warning")).toBeNull();
  });

  it("restores the fields of this card and no other", async () => {
    const { api, button, settle } = await draw({ silenceSeconds: 5, gain: 3, shortcut: "F2" });
    button("voice-recognition-restore")!.click();
    await settle();
    expect(api.stored()).toMatchObject({ silenceSeconds: 1.5, gain: 3, shortcut: "F2" });
    expect(Object.keys(api.save.mock.calls[0]![0]).sort()).toEqual(
      ["backend", "credential", "endpoint", "keywords", "language", "model", "noiseGate", "silenceSeconds"]
    );
  });
});
