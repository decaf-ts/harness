/**
 * @module harness-voice/ui/helpers/recorder
 * @description One recording of the microphone of the browser, as 16 kHz mono samples.
 * @summary Ported from the DSH (`tools/voice/client/audio.ts`): filters of the browser, a gain node
 * for the volume, an analyser for the level and the resampling of the browser at the end.
 */
import { assertSecureContext, VoiceCaptureError } from "./capture-error";

/** Samples per second of what the engines take. */
export const VOICE_SAMPLE_RATE = 16_000;

/** How the microphone is opened. */
export interface VoiceCaptureSettings {
  /** Name of the microphone as the browser gives it; empty is the default one. */
  readonly device: string;
  readonly gain: number;
  readonly echoCancellation: boolean;
  readonly noiseSuppression: boolean;
  readonly autoGainControl: boolean;
  readonly normalize: boolean;
}

/** Raises quiet speech without changing a loud or a silent recording. */
export function normalizePeak(samples: Float32Array): Float32Array {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak <= 0 || peak >= 0.5) return samples;
  const scale = Math.min(8, 0.9 / peak);
  return samples.map((sample) => Math.max(-1, Math.min(1, sample * scale)));
}

/** Float samples as PCM16. */
export function toPcm16(samples: Float32Array): Int16Array {
  return Int16Array.from(samples, (sample) => {
    const value = Math.max(-1, Math.min(1, sample));
    return Math.round(value * (value < 0 ? 32768 : 32767));
  });
}

/**
 * @description One microphone, from the permission to the samples
 * @summary One use: `start`, then `stop` or `release`; or `preview`, which opens the microphone only
 * for its level (DSH `Recording.preview()`), then `release`. A permission that arrives after
 * `release` closes its tracks at once.
 * @class VoiceRecorder
 */
export class VoiceRecorder {
  private stream?: MediaStream;
  private context?: AudioContext;
  private analyser?: AnalyserNode;
  private gainNode?: GainNode;
  private destination?: MediaStreamAudioDestinationNode;
  private recorder?: MediaRecorder;
  private chunks: Blob[] = [];
  private readonly buffer = new Float32Array(256);
  private released = false;
  private normalize = true;

  /**
   * @description Opens the microphone without recording: only its level is read
   * @param {VoiceCaptureSettings} settings - device, volume and filters.
   * @param {function(): void} onLost - the microphone was taken away.
   * @return {Promise<void>} once the level can be read.
   * @throws {VoiceCaptureError} `notSecure`, `denied`, `missing`, `interrupted` or `cancelled`.
   */
  async preview(settings: VoiceCaptureSettings, onLost: () => void): Promise<void> {
    assertSecureContext();
    const devices = (navigator as Partial<Navigator>).mediaDevices;
    if (!devices) throw new VoiceCaptureError("notSecure");
    this.normalize = settings.normalize;
    let stream = await this.request(devices, settings);
    if (settings.device) stream = await this.named(devices, settings, stream);
    if (this.released) {
      stream.getTracks().forEach((track) => track.stop());
      throw new VoiceCaptureError("cancelled");
    }
    this.stream = stream;
    try {
      this.context = new AudioContext();
      // Some webviews start suspended, which flattens the analyser.
      void Promise.resolve(this.context.resume?.()).catch(() => undefined);
      const gain = (this.gainNode = this.context.createGain());
      gain.gain.value = settings.gain;
      const destination = this.context.createMediaStreamDestination();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = this.buffer.length;
      this.context.createMediaStreamSource(stream).connect(gain);
      gain.connect(this.analyser);
      gain.connect(destination);
      this.destination = destination;
      for (const track of stream.getTracks()) {
        track.addEventListener("ended", () => {
          if (!this.released) onLost();
        });
      }
    } catch (error: unknown) {
      this.release();
      throw new VoiceCaptureError("missing", error instanceof Error ? error.message : String(error));
    }
  }

  /**
   * @description Opens the microphone and records
   * @param {VoiceCaptureSettings} settings - device, volume and filters.
   * @param {function(): void} onLost - the microphone was taken away while recording.
   * @return {Promise<void>} once it records.
   * @throws {VoiceCaptureError} `notSecure`, `denied`, `missing`, `interrupted` or `cancelled`.
   */
  async start(settings: VoiceCaptureSettings, onLost: () => void): Promise<void> {
    assertSecureContext();
    if (typeof MediaRecorder === "undefined") throw new VoiceCaptureError("missing");
    await this.preview(settings, onLost);
    this.check();
    try {
      this.recorder = new MediaRecorder(this.destination!.stream);
      this.recorder.ondataavailable = (event) => {
        if (!this.released && event.data.size > 0) this.chunks.push(event.data);
      };
      this.recorder.start();
    } catch (error: unknown) {
      this.release();
      throw new VoiceCaptureError("missing", error instanceof Error ? error.message : String(error));
    }
  }

  /** Changes the volume of the open microphone. */
  setGain(gain: number): void {
    if (this.gainNode) this.gainNode.gain.value = gain;
  }

  /** RMS of the microphone now, after the volume; 0 while none is open. */
  level(): number {
    if (!this.analyser) return 0;
    this.analyser.getFloatTimeDomainData(this.buffer);
    let sum = 0;
    for (const sample of this.buffer) sum += sample * sample;
    return Math.sqrt(sum / this.buffer.length);
  }

  /**
   * @description Ends the recording and answers its samples
   * @param {number} maxSeconds - what goes over it is left out.
   * @return {Promise<Int16Array>} 16 kHz mono PCM16; empty when nothing was captured.
   * @throws {VoiceCaptureError} `cancelled` when released meanwhile.
   */
  async stop(maxSeconds: number): Promise<Int16Array> {
    const recorder = this.recorder;
    const context = this.context;
    try {
      if (!recorder || !context || recorder.state !== "recording") return new Int16Array(0);
      await new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => resolve();
        recorder.stop();
      });
      this.stream?.getTracks().forEach((track) => track.stop());
      this.check();
      const blob = new Blob(this.chunks, { type: recorder.mimeType });
      if (blob.size === 0) return new Int16Array(0);
      const decoded = await context.decodeAudioData(await blob.arrayBuffer());
      this.check();
      const length = Math.max(1, Math.floor(Math.min(decoded.duration, maxSeconds) * VOICE_SAMPLE_RATE));
      const offline = new OfflineAudioContext(1, length, VOICE_SAMPLE_RATE);
      const source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start();
      const rendered = await offline.startRendering();
      this.check();
      const samples = rendered.getChannelData(0);
      return toPcm16(this.normalize ? normalizePeak(samples) : samples);
    } finally {
      this.release();
    }
  }

  /** Closes the microphone; safe to call again. */
  release(): void {
    if (this.released) return;
    this.released = true;
    if (this.recorder?.state === "recording") this.recorder.stop();
    this.stream?.getTracks().forEach((track) => track.stop());
    const context = this.context;
    this.context = this.analyser = this.gainNode = this.destination = this.stream = undefined;
    this.chunks = [];
    if (context && context.state !== "closed") void Promise.resolve(context.close()).catch(() => undefined);
  }

  private check(): void {
    if (this.released) throw new VoiceCaptureError("cancelled");
  }

  private async request(devices: MediaDevices, settings: VoiceCaptureSettings, deviceId?: string): Promise<MediaStream> {
    const { echoCancellation, noiseSuppression, autoGainControl } = settings;
    try {
      return await devices.getUserMedia({
        audio: {
          echoCancellation,
          noiseSuppression,
          autoGainControl,
          ...(deviceId && { deviceId: { exact: deviceId } }),
        },
        video: false,
      });
    } catch (error: unknown) {
      const name = (error as { name?: string })?.name;
      if (name === "NotAllowedError" || name === "SecurityError") throw new VoiceCaptureError("denied");
      if (name === "NotReadableError" || name === "AbortError") throw new VoiceCaptureError("interrupted");
      throw new VoiceCaptureError("missing");
    }
  }

  /**
   * The stored microphone is a name, and the browser gives names only after a permission: the default
   * one is opened first and changed for the named one when it is there.
   */
  private async named(devices: MediaDevices, settings: VoiceCaptureSettings, open: MediaStream): Promise<MediaStream> {
    if (this.released || open.getAudioTracks()[0]?.label === settings.device) return open;
    const all = await devices.enumerateDevices().catch(() => []);
    const wanted = all.find((device) => device.kind === "audioinput" && device.label === settings.device);
    if (!wanted?.deviceId) return open;
    open.getTracks().forEach((track) => track.stop());
    return this.request(devices, settings, wanted.deviceId);
  }
}
