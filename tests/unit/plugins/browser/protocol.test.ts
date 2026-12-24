import {
  BROWSER_ALWAYS_ALLOWED_LOOPBACK,
  BROWSER_APPROVAL_MODES,
  BROWSER_DEVICE_PRESETS,
  BROWSER_DEVICE_PRESET_NAMES,
  BROWSER_FORBIDDEN_SCHEMES,
  BROWSER_PANEL_ID,
  BROWSER_PERMISSIONS,
  BROWSER_ZOOM_CHOICES,
  DEFAULT_BROWSER_BASE_DIR,
  SCREENCAST_ACK_PACE_MS,
  SCREENCAST_FRAME_HEADER_BYTES,
  SCREENCAST_FRAME_MAGIC,
  SCREENCAST_MAX_BUFFERED,
  SCREENCAST_MAX_PENDING_FRAMES,
  SCREENCAST_MAX_TEXT_BYTES,
  SCREENCAST_PING_MS,
  SCREENCAST_QUALITY,
  SCREENCAST_MOTION_QUALITY,
} from "../../../../plugins/browser/src/shared/index";
import { describe, it, expect } from "vitest";

describe("browser shared constants and protocol", () => {
  it("defines the panel identity, defaults and limits", () => {
    expect(BROWSER_PANEL_ID).toBe("browser.panel");
    expect(BROWSER_APPROVAL_MODES).toEqual(["off", "mutating", "always"]);
    expect(BROWSER_ALWAYS_ALLOWED_LOOPBACK).toEqual(["localhost", "127.0.0.1", "::1", "0.0.0.0"]);
    expect(BROWSER_FORBIDDEN_SCHEMES).toContain("javascript");
    expect(DEFAULT_BROWSER_BASE_DIR).toBe("/browser-data");
    expect(BROWSER_DEVICE_PRESETS.phone).toEqual({ w: 390, h: 844 });
    expect(BROWSER_DEVICE_PRESET_NAMES).toEqual(["custom", "phone", "tablet", "desktop"]);
    expect(BROWSER_ZOOM_CHOICES).toEqual(["fit", "50", "75", "100", "125", "150"]);
  });

  it("defines the frame pacing constants", () => {
    expect(SCREENCAST_ACK_PACE_MS).toBe(100);
    expect(SCREENCAST_MAX_PENDING_FRAMES).toBe(64);
    expect(SCREENCAST_MAX_BUFFERED).toBe(8 * 1024 * 1024);
    expect(SCREENCAST_MAX_TEXT_BYTES).toBe(64 * 1024);
    expect(SCREENCAST_PING_MS).toBe(15000);
    expect(SCREENCAST_QUALITY).toBe(70);
    expect(SCREENCAST_MOTION_QUALITY).toBe(50);
    expect(SCREENCAST_FRAME_MAGIC).toBe(1);
    expect(SCREENCAST_FRAME_HEADER_BYTES).toBe(9);
  });

  it("lists the 13 site permission rows in order", () => {
    expect(BROWSER_PERMISSIONS.map((row) => row.id)).toEqual([
      "camera-microphone",
      "clipboard",
      "location",
      "notifications",
      "midi",
      "midi-sysex",
      "idle-detection",
      "speaker-selection",
      "window-management",
      "storage-access",
      "top-level-storage-access",
      "keyboard-lock",
      "file-system",
    ]);
    expect(BROWSER_PERMISSIONS.filter((row) => row.askable)).toHaveLength(6);
  });
});
