import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  OPEN_SKY_BROWSER_MESSAGES,
  browserCommand,
  browserMessage,
  browserURL,
  sameOrigin,
} from "../../src/shared/browser.js";
import {
  OPEN_SKY_MAX_AUDIO_BASE64,
  OPEN_SKY_VOICE_POLICY,
  approvalHint,
  assertLocalTranscription,
  isVoiceStop,
  validateTranscriptionRequest,
} from "../../src/shared/voice.js";

describe("OpenSky browser URL and command policy", () => {
  it("accepts only credential-free https URLs", () => {
    expect(browserURL("https://example.com/a?b=1#c")).toBe(
      "https://example.com/a?b=1#c"
    );
    expect(browserURL("https://example.com")).toBe("https://example.com/");
    expect(browserURL("http://example.com")).toBeNull();
    expect(browserURL("https://user@example.com")).toBeNull();
    expect(browserURL("https://user:pass@example.com")).toBeNull();
    expect(browserURL("https://example.com/a b")).toBeNull();
    expect(browserURL("https://example.com\\foo")).toBeNull();
    expect(browserURL("https://example.com/\u0007")).toBeNull();
    expect(browserURL("https://example.com/" + "a".repeat(4096))).toBeNull();
    expect(browserURL(42)).toBeNull();
    expect(browserURL(undefined)).toBeNull();
  });

  it("compares origins strictly", () => {
    expect(sameOrigin("https://example.com/a", "https://example.com")).toBe(true);
    expect(sameOrigin("https://example.com:443/a", "https://example.com")).toBe(true);
    expect(sameOrigin("https://other.example.com/a", "https://example.com")).toBe(false);
    expect(sameOrigin("http://example.com/a", "https://example.com")).toBe(false);
    expect(sameOrigin("https://example.com:8443/a", "https://example.com")).toBe(false);
    expect(sameOrigin("not a url", "https://example.com")).toBe(false);
  });

  it("opens and closes the browser through dedicated commands", () => {
    expect(browserCommand("open browser https://example.com")).toEqual({
      action: "open",
      url: "https://example.com/",
    });
    expect(
      browserCommand("open browser https://example.com/a?b=1")
    ).toEqual({
      action: "open",
      url: "https://example.com/a?b=1",
    });
    expect(
      browserCommand("OpenSky open browser https://example.com, please")
    ).toEqual({ action: "open", url: "https://example.com/" });
    expect(browserCommand("close browser")).toEqual({ action: "close" });
    expect(browserCommand("Close browser.")).toEqual({ action: "close" });
    expect(browserCommand("open browser")).toBeUndefined();
    expect(browserCommand("open browser http://example.com")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("open browser https://user@example.com")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("open browser https://example.com/a b")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("open browser " + "a".repeat(4100))).toEqual({
      action: "invalid",
    });
  });

  it("parses scoped click, type and select browser commands", () => {
    expect(browserCommand("browser click Submit")).toEqual({
      action: "click",
      name: "Submit",
    });
    expect(browserCommand("browser in Dialog > click OK")).toEqual({
      action: "click",
      name: "OK",
      scope: "Dialog",
    });
    expect(browserCommand("browser type q=hello")).toEqual({
      action: "type",
      name: "q",
      text: "hello",
    });
    expect(browserCommand("browser select size=Large")).toEqual({
      action: "select",
      name: "size",
      text: "Large",
    });
    expect(browserCommand("browser in Form > type q=hello")).toEqual({
      action: "type",
      name: "q",
      text: "hello",
      scope: "Form",
    });
    expect(browserCommand("browser in Form > select size=Large")).toEqual({
      action: "select",
      name: "size",
      text: "Large",
      scope: "Form",
    });
  });

  it("rejects unsafe or malformed browser commands", () => {
    expect(browserCommand("browser click you@example.com")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser click " + "a".repeat(97))).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser type q=")).toEqual({ action: "invalid" });
    expect(browserCommand("browser type q=hello\u0000world")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser type q=hello\rworld")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser type q=" + "a".repeat(5001))).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser in > click OK")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser in Dialog > click you@example.com")).toEqual({
      action: "invalid",
    });
    expect(browserCommand("browser something")).toEqual({ action: "invalid" });
    expect(browserCommand("hello")).toBeUndefined();
    expect(browserCommand("open chrome")).toBeUndefined();
  });

  it("maps browser feedback codes with a refused fallback", () => {
    for (const code of Object.keys(OPEN_SKY_BROWSER_MESSAGES)) {
      expect(browserMessage(code)).toBe(OPEN_SKY_BROWSER_MESSAGES[code]);
    }
    expect(browserMessage("unknown-code")).toBe(
      OPEN_SKY_BROWSER_MESSAGES.refused
    );
  });
});

describe("OpenSky local-first voice policy", () => {
  it("validates transcription requests and forces the local engine", () => {
    expect(OPEN_SKY_VOICE_POLICY).toEqual({
      engine: "local",
      allowCloudFallback: false,
      maxAudioBase64: OPEN_SKY_MAX_AUDIO_BASE64,
    });
    expect(Object.isFrozen(OPEN_SKY_VOICE_POLICY)).toBe(true);
    expect(OPEN_SKY_MAX_AUDIO_BASE64).toBe(8 * 1024 * 1024);

    expect(validateTranscriptionRequest({ audioBase64: "aGVsbG8=" })).toEqual({
      audioBase64: "aGVsbG8=",
      language: "auto",
      engine: "local",
    });
    expect(
      validateTranscriptionRequest({
        audioBase64: "aGVsbG8=",
        language: "en-US",
        engine: "auto",
      })
    ).toEqual({
      audioBase64: "aGVsbG8=",
      language: "en-US",
      engine: "local",
    });
    expect(
      validateTranscriptionRequest({
        audioBase64: "aGVsbG8=",
        language: "zh-Hans",
        engine: "local",
      })
    ).toMatchObject({ language: "zh-Hans", engine: "local" });

    for (const input of [
      undefined,
      {},
      { audioBase64: "" },
      { audioBase64: "   " },
      { audioBase64: 42 },
    ]) {
      expect(
        () => validateTranscriptionRequest(input),
        JSON.stringify(input)
      ).toThrow(/Audio sample is missing or exceeds the size limit/);
    }
    expect(() =>
      validateTranscriptionRequest({
        audioBase64: "a".repeat(OPEN_SKY_MAX_AUDIO_BASE64 + 1),
      })
    ).toThrow(/Audio sample is missing or exceeds the size limit/);
    expect(() =>
      validateTranscriptionRequest({ audioBase64: "aGVsbG8=", engine: "cloud" })
    ).toThrow(/Only the local transcription engine is allowed/);
    expect(() =>
      validateTranscriptionRequest({ audioBase64: "aGVsbG8=", engine: "remote" })
    ).toThrow(/Only the local transcription engine is allowed/);
    expect(() =>
      validateTranscriptionRequest({ audioBase64: "aGVsbG8=", language: "english" })
    ).toThrow(/Language must be a short language code/);
    expect(() =>
      validateTranscriptionRequest({ audioBase64: "aGVsbG8=", language: "z" })
    ).toThrow(/Language must be a short language code/);
    expect(() =>
      validateTranscriptionRequest({ audioBase64: "aGVsbG8=", language: 3 as any })
    ).toThrow(/Language must be a short language code/);
  });

  it("rejects cloud transcription results and invalid result text", () => {
    const local = {
      text: "hello",
      engine: "local",
      local: true,
      language: "en",
    };
    expect(assertLocalTranscription(local)).toBe(local);
    expect(assertLocalTranscription({ text: "", engine: "local", local: true })).toEqual({
      text: "",
      engine: "local",
      local: true,
    });
    expect(
      assertLocalTranscription({ text: "a".repeat(20000), engine: "local", local: true })
    ).toHaveProperty("text");
    expect(() =>
      assertLocalTranscription({ text: "hello", engine: "cloud", local: false })
    ).toThrow(/Cloud transcription fallback is not allowed/);
    expect(() =>
      assertLocalTranscription({ text: "hello", engine: "cloud" } as any)
    ).toThrow(/Cloud transcription fallback is not allowed/);
    expect(() =>
      assertLocalTranscription({ text: 42, engine: "local", local: true } as any)
    ).toThrow(/Transcription result is invalid/);
    expect(() =>
      assertLocalTranscription({
        text: "a".repeat(20001),
        engine: "local",
        local: true,
      })
    ).toThrow(/Transcription result is invalid/);
  });

  it("recognizes voice stop phrases and formats approval hints", () => {
    for (const text of ["stop", "Stop!", "cancel", "halt", "停", "停止", "중지", "멈춰"]) {
      expect(isVoiceStop(text), text).toBe(true);
    }
    for (const text of ["stop now", "stop listening", "hello", ""]) {
      expect(isVoiceStop(text), text).toBe(false);
    }
    expect(
      approvalHint({ yes: "allow", no: "no", number: 37, strict: true })
    ).toBe("Allow 37.");
  });
});
