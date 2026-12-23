/**
 * @module harness-voice/backend/engines/worker
 * @description The child process of Whisper or Parakeet
 * @summary The native engine loads only in the child, once, and answers one piece at a time:
 * one line of JSON in (the id, the WAV file and the language), one line out. The child ends
 * after a while with nothing to do, on a cancel, on a timeout and with its parent. The loading
 * of the packs and both recognizers follow the DSH (`tools/voice/host/native-child.ts`).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import type { VoiceGpuVariant, VoiceLocalEngine } from "../../shared/catalog.js";
import { VoiceError, VoiceTranscriptionError } from "../../shared/errors.js";
import { toWav } from "./wav.js";

const TAG = "DCFVOICE ";

const SCRIPT = String.raw`
const [engine, wrapper, variant, packRoot, ...files] = process.argv.slice(1);
const { registerHooks } = require('node:module');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const say = (message) => process.stdout.write('DCFVOICE ' + JSON.stringify(message) + '\n');
const why = (error) => String((error && error.message) || error);
if (variant) {
  const name = '@fugood/node-whisper-' + process.platform + '-' + process.arch + '-' + variant;
  registerHooks({ resolve(specifier, context, next) {
    const entry = join(packRoot, name, 'index.node');
    if (specifier === name && existsSync(entry)) return { url: pathToFileURL(entry).href, shortCircuit: true };
    return next(specifier, context);
  } });
}
async function load() {
  if (engine === 'whisper') {
    const whisper = require(wrapper);
    const context = await whisper.initWhisper({ filePath: files[0], useGpu: Boolean(variant) }, variant || undefined);
    return async (file, language) =>
      String((await context.transcribeFile(file, { language: language || 'auto', temperature: 0 }).promise).result || '').trim();
  }
  const sherpa = require(wrapper);
  const [encoder, decoder, joiner, tokens] = files;
  const recognizer = new sherpa.OfflineRecognizer({ modelConfig: {
    transducer: { encoder, decoder, joiner }, tokens, modelType: 'nemo_transducer', provider: 'cpu',
    numThreads: Math.min(4, require('node:os').availableParallelism()), decodingMethod: 'greedy_search',
  } });
  return async (file) => {
    const wav = readFileSync(file);
    const samples = new Float32Array((wav.length - 44) >> 1);
    for (let i = 0; i < samples.length; i++) samples[i] = wav.readInt16LE(44 + i * 2) / 32768;
    const stream = recognizer.createStream();
    stream.acceptWaveform({ sampleRate: 16000, samples });
    recognizer.decode(stream);
    return String(recognizer.getResult(stream).text || '').trim();
  };
}
const loading = load();
loading.catch((error) => process.stdout.write('DCFVOICE ' + JSON.stringify({ fatal: why(error) }) + '\n', () => process.exit(1)));
async function main() {
  for await (const line of require('node:readline').createInterface({ input: process.stdin })) {
    const { id, file, language } = JSON.parse(line);
    const run = await loading;
    try { say({ id, text: await run(file, language) }); }
    catch (error) { say({ id, error: why(error) }); }
  }
  process.exit(0);
}
main().catch(() => undefined);
`;

/** What one child loads. */
export interface SpeechWorkerInput {
  readonly engine: VoiceLocalEngine;
  /** Folder of the wrapper package of the engine. */
  readonly wrapper: string;
  /** The model file of Whisper, or encoder, decoder, joiner and tokens of Parakeet. */
  readonly files: readonly string[];
  /** Driver of the pack to use; absent is the processor. */
  readonly variant?: VoiceGpuVariant;
  /** `node_modules` folder of that pack. */
  readonly packRoot?: string;
  readonly env: NodeJS.ProcessEnv;
  /** Time with no piece after which the child ends. */
  readonly idleMs?: number;
  /** Time a piece may take. */
  readonly timeoutMs?: number;
}

/** The first line of what the child said, short enough for an answer. */
function short(reason: string): string {
  return reason.replace(/\s+/g, " ").trim().slice(0, 200);
}

/**
 * @description One warm child process of a local engine
 * @summary The caller sends one piece at a time. A worker that ended is `ended` and is not
 * used again.
 * @class SpeechWorker
 * @category Plugins
 */
export class SpeechWorker {
  private readonly child: ChildProcess;
  private readonly folder = mkdtempSync(join(tmpdir(), "harness-voice-"));
  private readonly closed: Promise<void>;
  private waiting?: { id: number; resolve(text: string): void; reject(error: Error): void };
  private idle?: ReturnType<typeof setTimeout>;
  private pieces = 0;
  private reason = "";
  /** Whether the child is gone or going. */
  ended = false;

  constructor(private readonly input: SpeechWorkerInput) {
    const env = { ...input.env };
    // sherpa-onnx finds its libraries beside the addon of the platform package.
    if (input.engine === "parakeet" && process.platform === "linux") {
      env["LD_LIBRARY_PATH"] = join(input.wrapper, "..", `sherpa-onnx-linux-${process.arch}`);
    }
    this.child = spawn(
      process.execPath,
      ["-e", SCRIPT, input.engine, input.wrapper, input.variant ?? "", input.packRoot ?? "", ...input.files],
      { stdio: ["pipe", "pipe", "pipe"], env }
    );
    this.child.stdin?.on("error", () => undefined);
    this.child.stderr?.setEncoding("utf8");
    this.child.stderr?.on("data", (chunk: string) => (this.reason = (this.reason + chunk).slice(-4000)));
    createInterface({ input: this.child.stdout! }).on("line", (line) => this.read(line));
    this.closed = new Promise<void>((resolve) => {
      const end = (): void => {
        this.ended = true;
        clearTimeout(this.idle);
        rmSync(this.folder, { recursive: true, force: true });
        this.waiting?.reject(
          new VoiceTranscriptionError(`The engine stopped: ${short(this.reason) || "no reason given"}`, 503)
        );
        this.waiting = undefined;
        resolve();
      };
      this.child.once("error", end);
      this.child.once("close", end);
    });
  }

  /**
   * @description Turns one piece into text
   * @param {Buffer} pcm - 16 kHz mono PCM16LE.
   * @param {string} language - language of Whisper; Parakeet finds it by itself.
   * @param {AbortSignal} signal - the caller going away; it ends the child.
   * @return {Promise<string>} the text.
   * @throws {VoiceTranscriptionError} 503 the engine fails; 504 no answer in time.
   */
  async transcribe(pcm: Buffer, language: string, signal: AbortSignal): Promise<string> {
    clearTimeout(this.idle);
    const id = ++this.pieces;
    const file = join(this.folder, `${id}.wav`);
    const abort = (): void => void this.kill(new VoiceError("Transcription cancelled", "VoiceCancelledError", 499));
    let limit: ReturnType<typeof setTimeout> | undefined;
    signal.addEventListener("abort", abort, { once: true });
    try {
      await writeFile(file, toWav(pcm), { mode: 0o600 });
      if (signal.aborted) abort();
      if (this.ended) throw new VoiceTranscriptionError(`The engine stopped: ${short(this.reason)}`, 503);
      return await new Promise<string>((resolve, reject) => {
        this.waiting = { id, resolve, reject };
        limit = setTimeout(
          () => void this.kill(new VoiceTranscriptionError("The engine gave no answer in time", 504)),
          this.input.timeoutMs ?? 120_000
        );
        this.child.stdin?.write(`${JSON.stringify({ id, file, language })}\n`);
      });
    } finally {
      clearTimeout(limit);
      signal.removeEventListener("abort", abort);
      await rm(file, { force: true });
      if (!this.ended) this.idle = setTimeout(() => void this.kill(), this.input.idleMs ?? 60_000);
    }
  }

  /** Ends the child; resolves once the process and its folder are gone. */
  kill(error?: Error): Promise<void> {
    this.ended = true;
    clearTimeout(this.idle);
    if (error) {
      this.waiting?.reject(error);
      this.waiting = undefined;
    }
    this.child.kill("SIGKILL");
    return this.closed;
  }

  private read(line: string): void {
    if (!line.startsWith(TAG)) return;
    const message = JSON.parse(line.slice(TAG.length)) as { id?: number; text?: string; error?: string; fatal?: string };
    if (message.fatal !== undefined) {
      this.reason = message.fatal;
      void this.kill(new VoiceTranscriptionError(`The engine does not load: ${short(message.fatal)}`, 503));
      return;
    }
    const waiting = this.waiting;
    if (!waiting || waiting.id !== message.id) return;
    this.waiting = undefined;
    if (message.error === undefined) waiting.resolve(message.text ?? "");
    else waiting.reject(new VoiceTranscriptionError(`The engine failed: ${short(message.error)}`, 503));
  }
}
