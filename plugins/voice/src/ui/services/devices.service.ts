/**
 * @module harness-voice/ui/services/devices.service
 * @description The microphones the browser gives, read without opening any.
 */
import { Injectable, signal } from "@angular/core";

/** Names of the microphones; `unnamed` says the browser hides some until a permission is given. */
export interface VoiceDevices {
  readonly names: readonly string[];
  readonly unnamed: boolean;
}

/**
 * @description The list of microphones, shared by the microphone card and the capture test
 * @class DcfHarnessVoiceDevicesService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessVoiceDevicesService {
  readonly list = signal<VoiceDevices>({ names: [], unnamed: false });

  async refresh(): Promise<void> {
    const media = (navigator as Partial<Navigator>).mediaDevices;
    const all = await media?.enumerateDevices().catch(() => []);
    const inputs = (all ?? []).filter(
      (device) => device.kind === "audioinput" && device.deviceId !== "default" && device.deviceId !== "communications"
    );
    this.list.set({
      names: [...new Set(inputs.map((device) => device.label).filter(Boolean))],
      unnamed: inputs.some((device) => !device.label),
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
