import { describe, expect, it, vi } from "vitest";
import en from "../i18n/en.json";
import pt from "../i18n/pt.json";
import {
  VoiceControlError,
  type VoiceControlCallOptions,
  type VoiceControlResolution,
} from "../transport/voice.client";
import { resolveVoiceControl } from "./voice-control";

const resolution: VoiceControlResolution = {
  surface: "ui",
  op: "ui.targets",
  args: { kinds: ["forms", "actions"] },
  channel: "voice",
  policyRev: "pv_1",
};

function transport(
  resolveControl: (
    utterance: string,
    options?: VoiceControlCallOptions
  ) => Promise<VoiceControlResolution | null> = vi.fn(async () => resolution),
  executeControl: (
    resolution: VoiceControlResolution,
    options?: VoiceControlCallOptions
  ) => Promise<unknown> = vi.fn(async () => ({ attached: true }))
) {
  return {
    resolveControl,
    executeControl,
  };
}

describe("resolveVoiceControl", () => {
  it("keeps dictation for empty or disabled utterances without asking the transport", async () => {
    const calls: string[] = [];
    const t = transport(
      vi.fn(async () => {
        calls.push("resolve");
        return resolution;
      }),
      vi.fn(async () => {
        calls.push("execute");
        return undefined;
      })
    );

    await expect(resolveVoiceControl(t, "   ")).resolves.toEqual({ kind: "dictation" });
    await expect(
      resolveVoiceControl(t, "show me the forms", { enabled: false })
    ).resolves.toEqual({ kind: "dictation" });
    expect(calls).toEqual([]);
  });

  it("keeps dictation when the transport cannot resolve or execute controls", async () => {
    const t = { resolveControl: undefined, executeControl: undefined };
    await expect(resolveVoiceControl(t, "show me the forms")).resolves.toEqual({
      kind: "dictation",
    });
  });

  it("executes a resolved op deterministically and forwards session and signal", async () => {
    const resolveControl = vi.fn(async () => resolution);
    const executeControl = vi.fn(async () => ({ attached: true, forms: [] }));
    const controller = new AbortController();
    const options: VoiceControlCallOptions = {
      session: "session-1",
      signal: controller.signal,
    };

    const outcome = await resolveVoiceControl(
      transport(resolveControl, executeControl),
      "  show me the forms  ",
      options
    );

    expect(resolveControl).toHaveBeenCalledOnce();
    expect(resolveControl).toHaveBeenCalledWith("show me the forms", options);
    expect(executeControl).toHaveBeenCalledOnce();
    expect(executeControl).toHaveBeenCalledWith(resolution, options);
    expect(outcome).toEqual({
      kind: "executed",
      surface: "ui",
      op: "ui.targets",
      result: { attached: true, forms: [] },
    });
  });

  it("omits absent session and signal from transport calls", async () => {
    const resolveControl = vi.fn(async () => resolution);
    const executeControl = vi.fn(async () => undefined);
    await resolveVoiceControl(transport(resolveControl, executeControl), "show forms");
    expect(resolveControl).toHaveBeenCalledWith("show forms", {});
    expect(executeControl).toHaveBeenCalledWith(resolution, {});
  });

  it("keeps dictation when no phrase matches or the resolver returns null", async () => {
    const resolveControl = vi.fn(async () => null);
    const executeControl = vi.fn(async () => ({ attached: true }));
    await expect(
      resolveVoiceControl(transport(resolveControl, executeControl), "hello there")
    ).resolves.toEqual({ kind: "dictation" });
    expect(resolveControl).toHaveBeenCalledOnce();
    expect(executeControl).not.toHaveBeenCalled();
  });

  it("falls back to dictation when the resolver request fails", async () => {
    for (const failure of [
      new VoiceControlError("CAPABILITY_UNAVAILABLE", "The control server did not answer", undefined, 503),
      new Error("offline"),
    ]) {
      const resolveControl = vi.fn(async () => {
        throw failure;
      });
      const executeControl = vi.fn(async () => undefined);
      await expect(
        resolveVoiceControl(transport(resolveControl, executeControl), "open the settings")
      ).resolves.toEqual({ kind: "dictation" });
      expect(executeControl).not.toHaveBeenCalled();
    }
  });

  it("returns an approval outcome when execution needs human approval", async () => {
    const resolveControl = vi.fn(async () => resolution);
    const executeControl = vi.fn(async () => {
      throw new VoiceControlError(
        "APPROVAL_REQUIRED",
        "human approval is required",
        { surface: "ui", op: "ui.form.submit" }
      );
    });
    const outcome = await resolveVoiceControl(
      transport(resolveControl, executeControl),
      "submit the form",
      { session: "s-1" }
    );
    expect(outcome).toEqual({
      kind: "approval",
      surface: "ui",
      op: "ui.targets",
      message: "human approval is required",
      details: { surface: "ui", op: "ui.form.submit" },
    });
    expect(executeControl).toHaveBeenCalledOnce();
  });

  it("returns a refused outcome for policy denials and other execution failures", async () => {
    const resolveControl = vi.fn(async () => resolution);

    const denied = await resolveVoiceControl(
      transport(
        resolveControl,
        vi.fn(async () => {
          throw new VoiceControlError(
            "POLICY_DENIED",
            "policy denied the operation",
            { reasonCode: "EXPLICIT_DENY" }
          );
        })
      ),
      "delete the workspace"
    );
    expect(denied).toEqual({
      kind: "refused",
      surface: "ui",
      op: "ui.targets",
      code: "POLICY_DENIED",
      message: "policy denied the operation",
      details: { reasonCode: "EXPLICIT_DENY" },
    });

    const generic = await resolveVoiceControl(
      transport(
        resolveControl,
        vi.fn(async () => {
          throw new Error("boom");
        })
      ),
      "trigger the action"
    );
    expect(generic).toEqual({
      kind: "refused",
      surface: "ui",
      op: "ui.targets",
      code: "INTERNAL",
      message: "boom",
    });

    const coded = await resolveVoiceControl(
      transport(
        resolveControl,
        vi.fn(async () => {
          throw Object.assign(new Error("action was not found"), {
            code: "NOT_FOUND",
            details: { action: "missing" },
          });
        })
      ),
      "click save"
    );
    expect(coded).toEqual({
      kind: "refused",
      surface: "ui",
      op: "ui.targets",
      code: "NOT_FOUND",
      message: "action was not found",
      details: { action: "missing" },
    });
  });

  it("keeps the voice.control keys in both en and pt catalogues", () => {
    for (const catalogue of [en, pt]) {
      expect(catalogue.voice.control.executed).toContain("{op}");
      expect(catalogue.voice.control.approvalRequired).toContain("{op}");
      expect(catalogue.voice.control.approvalRequired).toContain("{reason}");
      expect(catalogue.voice.control.refused).toContain("{reason}");
    }
  });
});
