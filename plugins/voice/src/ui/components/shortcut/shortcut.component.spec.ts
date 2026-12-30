/**
 * @module harness-voice/ui/components/shortcut/shortcut.component.spec
 * @summary The keys the field takes, refuses and lets pass.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCard } from "../../helpers/draw-card";
import { server } from "../../helpers/fakes";
import { DcfHarnessVoiceShortcutComponent } from "./shortcut.component";

afterEach(() => vi.unstubAllGlobals());

async function draw(api = server()) {
  const card = await drawCard(DcfHarnessVoiceShortcutComponent, { api });
  /** Presses a key in the field; answers whether the field kept it for itself. */
  const press = (key: string): boolean => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    card.field("shortcut")!.dispatchEvent(event);
    card.fixture.detectChanges();
    return event.defaultPrevented;
  };
  return { ...card, press };
}

describe("DcfHarnessVoiceShortcutComponent", () => {
  it("draws nothing before the settings are read", async () => {
    const { host, text } = await drawCard(DcfHarnessVoiceShortcutComponent, { load: false });
    expect(text(host)).toBe("");
  });

  it("saves the function key pressed, once", async () => {
    const { api, field, press, settle } = await draw();
    expect(field("shortcut")!.value).toBe("F8");
    expect(press("F24")).toBe(true);
    await settle();
    expect(field("shortcut")!.value).toBe("F24");
    expect(press("F24")).toBe(true);
    await settle();
    expect(api.save.mock.calls).toEqual([[{ shortcut: "F24" }]]);
  });

  it("refuses any other key, and lets the keys that move the focus pass", async () => {
    const { api, alerts, press, settle } = await draw();
    for (const key of ["a", "F25", "Enter"]) expect([key, press(key)]).toEqual([key, true]);
    expect(alerts()).toEqual(["Only the keys F1 to F24 can be the shortcut."]);
    for (const key of ["Tab", "Shift", "Control", "Alt", "Meta"]) expect([key, press(key)]).toEqual([key, false]);
    await settle();
    expect(api.save).not.toHaveBeenCalled();
    press("F9");
    expect(alerts()).toEqual([]);
  });

  it("restores the key and its way, and forgets the refusal", async () => {
    const api = server();
    api.set({ shortcut: "F2", shortcutMode: "hold", gain: 3 });
    const { alerts, button, field, press, settle } = await draw(api);
    press("a");
    expect(alerts()).toHaveLength(1);
    button("voice-shortcut-restore")!.click();
    await settle();
    expect(alerts()).toEqual([]);
    expect(api.save.mock.calls).toEqual([[{ shortcut: "F8", shortcutMode: "toggle" }]]);
    expect(field("shortcut")!.value).toBe("F8");
  });

  it("shows why the server refused the key", async () => {
    const { api, alerts, press, until } = await draw();
    api.save.mockRejectedValueOnce(new Error("[VoiceClientError][400] shortcut is taken"));
    press("F5");
    await until(() => expect(alerts()).toEqual(["shortcut is taken"]));
  });
});
