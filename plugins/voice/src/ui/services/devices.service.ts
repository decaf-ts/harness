/**
 * @module harness-voice/ui/services/devices.service
 * @description The microphones the browser gives, read without opening any.
 */
import { Injectable, signal } from "@angular/core";

/** The microphones: their names, and the ids of those the browser gives without one. */
export interface VoiceDevices {
  readonly names: readonly string[];
  readonly unnamed: readonly string[];
}

/**
 * @description The list of microphones, shared by the microphone card and the capture test
 * @class DcfHarnessVoiceDevicesService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessVoiceDevicesService {
  readonly list = signal<VoiceDevices>({ names: [], unnamed: [] });

  async refresh(): Promise<void> {
    const media = (navigator as Partial<Navigator>).mediaDevices;
    const all = await media?.enumerateDevices().catch(() => []);
    const inputs = (all ?? []).filter(
      // Without a permission the browser gives entries with no id: they are not microphones to choose.
      (device) =>
        device.kind === "audioinput" && !!device.deviceId && !["default", "communications"].includes(device.deviceId)
    );
    this.list.set({
      names: [...new Set(inputs.map((device) => device.label).filter(Boolean))],
      unnamed: inputs.filter((device) => !device.label).map((device) => device.deviceId),
    });
  }

  /** Reads now and at each change of the devices; answers how to stop. */
  watch(): () => void {
    const media = (navigator as Partial<Navigator>).mediaDevices;
    const changed = (): void => void this.refresh();
    media?.addEventListener("devicechange", changed);
    changed();
    return () => media?.removeEventListener("devicechange", changed);
  }
}
