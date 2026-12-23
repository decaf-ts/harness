# Voice in the harness: what SKT Voice has and `plugins/voice` does not

Date: 2026-12-23. State: the first version of `plugins/voice` is delivered and in its second review. This file is the base of the
next voice spec. It compares three things:

- **SKT Voice**: the owner's plugin in the DSH (`dsh/src/tools/voice`, the widget in `dsh/src/widget`, its Rust core in
  `dsh/src/native/desktop`). Read only, never changed; it is not reduced, at most its model catalogue gets shorter.
- **for-os**: `@decaf-ts/for-os` 1.2.0, module `voice`. Used as it is; its package is not changed from here.
- **Here**: `plugins/voice` (`@decaf-ts/harness-voice`), report in `workdocs/ai/tasks/.history/voice-plugin/`.

What was read: the code of for-os voice except the engines `voxtype` and `superwhisper`; the code of SKT Voice except Voice Studio and
the echo and meeting detection modules. Nothing of the models below was run on this machine.

## 1. Decisions of the owner

| Decision | State |
| --- | --- |
| The voice work is made here, in `plugins/voice` | decided |
| Everything SKT Voice has and we do not will come: engines, review of the text, speech, GPU, meetings | decided |
| Where each part lives in the end, for-os or harness | **open** |
| Audio cuts, to pass the 29 seconds: made here, one round after the present delivery | decided |
| Which models stay in the catalogue (section 7) | **open**, he sends the numbers |
| LFM2.5 350M is good enough for the review of the text | decided |
| The microphone of the machine is the default, the one of the browser is for remote access | he likes it; the browser one is not asked yet |
| At least one female voice in Portuguese | asked, see section 6 |

for-os may ask for Rust (its author's preference, not confirmed). Its voice part is TypeScript today; Rust is only the tray and the
notifications, compiled when it is installed.

## 2. What exists here now

Button of the composer (slot `chat-region.composer.microphone`), shortcut F1 to F24 (default F8; tap or hold), Escape, one settings
model, routes `/voice/*`, one recording at a time, only from the machine itself, off by default. Contract `VoiceEngine` in
`src/backend/engines/contract.ts`; a new engine is one file and one line in `VOICE_ENGINE_FACTORIES`. Engines: `native` (for-os, local)
and `remote` (OpenAI transcription API).

Limits: 29 seconds; the local model lists no Portuguese (en, de, fr, es, it, nl, pl, and `auto`).

## 3. Comparison

| | SKT Voice | for-os | Here |
| --- | --- | --- | --- |
| Local engines | whisper.cpp (6 models), sherpa-onnx (Parakeet v3) | Whistle, 17 MB, CPU | the one of for-os |
| Portuguese, local | yes | not listed | no |
| Endpoint of the OpenAI API | yes | yes | yes |
| GPU | CUDA and Vulkan packs for whisper and llama, falls back to CPU | no | no |
| Model downloads, check by SHA-256, recommendation by hardware | yes | one fixed model | no |
| Length | up to 600 s, default 120 | 29 s | 29 s |
| Stops in silence | yes, 1.5 s | no | no |
| Phrases invented in silence are dropped | yes, fixed list | no | no |
| Microphone | browser, with choice, gain and filters | machine, ffmpeg | machine |
| Audio given by a client | yes, HTTP with token | no | no |
| Review of the text by a model | yes, local or by provider | no | no |
| Speech | 4 engines, all pt-BR | no | no |
| Meetings | yes, two channels, speakers, summary | no | no |
| Shortcut outside the app, paste in any window, tray | yes, desktop widget in Rust | yes (X11 only) | no |
| Hold to talk | yes | yes | yes |
| Words that help recognition | no | yes | yes, field `keywords` |
| Voice commands that call tools | no | yes, Needle, 35 MB | no |
| Goes back to the window where the recording began before the paste | no | yes | does not apply |
| Wake phrase | stored, nothing listens to it | no | no |

## 4. What is missing here, and what each piece needs

Order proposed, not decided.

1. **Audio cuts.** One continuous capture with ffmpeg; cut in a pause near 25 s; each piece is transcribed while the person still
   speaks; join in order. The transcript step of the for-os engines only needs the file of the session, so for-os does not change.
   SKT Voice has the cut: `splitAtSilence` in `host/sherpa.ts` (lowest 100 ms window between 15 and 20 s). Care: seams (repeated
   word, capital, comma), speech with no pause (overlap and remove the repetition, as `deduplicateChunkSeam` of the meeting recorder
   does), cancel or failure in the middle. Parallel copies of the model only if one is slower than the speech: measure first.
2. **Engines with Portuguese.** Parakeet through `sherpa-onnx-node`, Whisper through `@fugood/whisper.node`, each in a child process
   (`host/native-child.ts`). With them: downloads, model folder, removal, status, and the choice of a model in the settings.
   `cactus-needle`, used by for-os, runs only its own `.cact` models: it cannot run these.
3. **Silence.** Stop by itself (`silenceTimeoutSeconds`, `noiseGate`) and `dropSilenceArtifact`.
4. **Review of the text** ("polish"). Modes: as spoken, clean, task for the agent, note. The transcript goes fenced as data, with the
   order not to answer it; an empty or too long answer gives the original. Local: a server already on ports 1234, 8080 or 11434, or
   `@fugood/llama.node` with a GGUF file, unloaded after 5 minutes; or a provider of the harness. Neither whisper.node nor sherpa-onnx
   can do it (the punctuation models of sherpa-onnx are Chinese and English), so `llama.node` is needed. It takes about 32 MB.
5. **Speech** (section 6), and playing it in the chat.
6. **GPU.** The packs of `host/gpu-packs.ts`. Vulkan is also GPU (NVIDIA, AMD, Intel), not CPU. Kokoro and MOSS run on the CPU in SKT
   Voice, fixed in its code.
7. **Microphone of the browser**, for access from another device: the server refuses to record in that case today.
8. **Meetings.** The largest piece. The packed Linux helper cannot capture the system audio until it is built again with PipeWire;
   Windows is not built; no macOS.
9. **Shortcut outside the application.** The desktop widget of the owner already does it, in Rust.

Settings of SKT Voice that wait for these pieces: `polish.*`, `modelSources`, `userAddedFolder`, `silenceTimeoutSeconds`,
`noiseGate`, `acceleration.*`, `narrator.*`, `noteRecord.*`, `wakePhrase`.

### for-os or harness, when he decides

Rule discussed: what runs on the machine and does not need the harness goes to for-os (engines, cuts, silence, local review, speech);
the harness keeps the button, the microphone of the browser, the screens, the review by provider and the playing of the speech. The
bridge would be an optional review function that for-os receives.

In Rust: transcription and review are thin layers over whisper.cpp, sherpa-onnx and llama.cpp, with the same model files. The manager
of the speech is TypeScript; only its engine is Python (one script of 164 lines that calls four Python libraries).

## 5. Parakeet and Whisper

Parakeet v3: much faster on the CPU, 0.7 GB, 25 European languages with Portuguese, finds the language by itself (it cannot be fixed),
tends to give nothing in silence. Whisper: about 100 languages, language can be fixed, small models from 78 MB, large ones need a GPU,
invents phrases in silence. Suggestion: Parakeet as default, Whisper turbo in reserve. To decide with the same phrases of the owner,
technical terms included.

## 6. Speech and voices

| | Kokoro | MOSS-TTS-Nano | Chatterbox | Qwen3-TTS 0.6B | Pocket TTS |
| --- | --- | --- | --- | --- | --- |
| In SKT Voice | yes | yes | yes | yes | no |
| Size | 327 MB, 0.5 MB a voice | 0.3 GB | 3.2 GB | 2.5 GB | 219 MB, 6 MB a voice (`portuguese_24l`, preview: 672 MB, 25 MB a voice) |
| Clones a voice | no | yes | yes | yes | yes, up to 30 s of audio |
| GPU | no | no | recommended | NVIDIA | no, 2 cores |
| Without Python | `kokoroxide` (Rust), not tried in pt-BR; needs `espeak-ng` | official ONNX, the loop has to be written | community ONNX | `qwen_tts`, `wavekat-tts` (Rust) | **official Rust port**, also in sherpa-onnx |
| License of the model | Apache-2.0 | Apache-2.0 | MIT | Apache-2.0 | CC-BY-4.0 (code MIT); cloning needs a Hugging Face account that accepts the terms, and consent of the owner of the voice |

Pocket TTS (Kyutai, https://github.com/kyutai-labs/pocket-tts) is the candidate for the light default: small, CPU, clones, Rust, about
200 ms to the first sound, about 6 times real time on a MacBook Air M4 (their number). It can take the place of MOSS and Chatterbox,
which are the hard ones to port.

**Voices in Portuguese**

- Kokoro: Dora (female), Alex, Santa. It does not read audio: a voice is a `.pt` file. KVoiceWalk
  (https://github.com/RobViren/kvoicewalk, Apache-2.0) gets near a target audio by trial and error; approximate and slow, not tried.
- Pocket TTS: one Brazilian voice, Rafael (male). The other ready voices speak Portuguese, probably with an accent. It cannot read the
  voice files of Kokoro, but it clones an audio made by Kokoro.
- **Female voices that already come with Pocket TTS**, the fastest way: they speak Portuguese too, probably with the accent of their
  language. English: Anna, Jane, Azelma, Caro Davy, Eponine, Eve, Fantine, Mary, Vera. French: Estelle. Spanish: Lola. The Portuguese
  model has a file for each one (6 to 7 MB). Hear them at https://kyutai.org/tts/, Portuguese, choosing the voice.
- **New female voice for Pocket TTS, no install**: (1) make it from a description at
  https://huggingface.co/spaces/Qwen/Qwen3-TTS-Voice-Design, in Portuguese, about 25 s, and download the audio; (2) hear it at
  https://huggingface.co/spaces/KevinAHM/pocket-tts-web, Portuguese, uploading that audio. Check the accent: the model says only
  "Portuguese". The audio itself is the voice; the plugin can convert it once.
- Voice of the owner: about 25 s recorded, then `uvx pocket-tts export-voice voice.wav voice.safetensors --language portuguese`.
- To hear Rafael: https://kyutai.org/tts/, section Kyutai Pocket TTS, Portuguese.

For the plugin: a library of voices, each one an audio with a name, converted once for the engine in use, and with who allowed it.

**CPU**: ONNX Runtime uses AVX2 and AVX-512 by itself; `int8` models; threads near the physical cores. OpenVINO is for Intel. The
machine of the owner: Ryzen 9 7950X (AVX-512, VNNI), RTX 5060 Ti 8 GB, X11, ffmpeg installed.

## 7. Catalogue of SKT Voice, for the owner to choose

A list only: nothing is downloaded until a model is chosen. `*` is recommended in the catalogue.

| No. | Transcription | Size |
| --- | --- | --- |
| 1 to 6 | Whisper tiny, base, small, medium, large v3, large v3 turbo | 78 MB, 148 MB, 488 MB, 1.5 GB, 3.1 GB, 1.6 GB |
| 7 | Parakeet v3 | 0.7 GB |

| No. | Review of the text | Size |
| --- | --- | --- |
| 8 to 12 | LFM2.5 230M, LFM2.5 350M\*, LFM2.5 1.2B, LFM2 2.6B, LFM2.5 8B MoE | 0.2, 0.4, 0.7, 1.6, 5.2 GB |
| 13 to 15 | Llama 3.2 1B, Llama 3.2 3B\*, Llama 3.1 8B | 0.8, 2, 4.9 GB |
| 16 to 18 | Gemma 3 1B, 4B, 12B | 0.8, 2.5, 7.3 GB |
| 19 to 26 | Gemma 4 E2B, E2B QAT, E4B, E4B QAT\*, 26B MoE, 26B MoE QAT, 31B, 31B QAT | 3.5, 3.3, 5.4, 5.2, 17, 14.4, 19.6, 17.7 GB |
| 27 to 30 | Qwen2.5 1.5B, 3B, 7B, 7B Q5 | 1.3, 2.4, 4.7, 5.4 GB |
| 31 to 35 | Qwen3 1.7B, 4B, 8B, 8B Q5, 32B | 1.8, 2.5, 5, 5.9, 19.8 GB |
| 36 to 38 | Qwen3.5 2B, 4B, 9B\* | 1.4, 3, 6.2 GB |
| 39 to 42 | Mistral 7B v0.3, Mistral 7B v0.3 Q5, Mistral Nemo 12B\*, GPT-OSS 20B\* | 4.4, 5.1, 7.5, 12.1 GB |

| No. | Speech | Size |
| --- | --- | --- |
| 43 to 46 | Kokoro, MOSS-TTS-Nano, Chatterbox, Qwen3-TTS 0.6B | 0.3, 0.3, 3.2, 2.5 GB |
| 47 | Pocket TTS (new) | 0.2 GB |

Two small files (34 MB) separate the speakers in a meeting: they come only with meetings.

## 8. To prove before the spec

- Portuguese of the owner in Parakeet, in Whisper turbo and in the `auto` of for-os, with the same phrases.
- Speed of Whistle against the speech: it decides if the cuts need two copies of the model.
- LFM2.5 350M reviewing Portuguese with technical terms.
- Pocket TTS against Kokoro with the same phrase; the accent of a voice made by Qwen Voice Design.
- Versions and licenses of the Rust crates, if the speech goes to Rust.
