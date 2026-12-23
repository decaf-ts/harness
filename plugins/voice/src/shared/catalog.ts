/**
 * @module harness-voice/shared/catalog
 * @description The models, engines and graphics packs the voice plugin can install
 * @summary Everything is pinned here by address and hash: nothing of a request names a download.
 * The recommendation and the reading of the card are ported from the DSH (`tools/voice/host`).
 */

import type { VoiceInstallState } from "./health.js";

/** Ids of the Whisper models. */
export type WhisperModelId = "tiny" | "base" | "small" | "medium" | "large" | "turbo";
/** Id of the only Parakeet model. */
export const PARAKEET_MODEL_ID = "parakeet-tdt-0.6b-v3";
/** Engines that run a downloaded model in a process of ours. */
export type VoiceLocalEngine = "whisper" | "parakeet";
/** Drivers of the graphics card. */
export type VoiceGpuVariant = "cuda" | "vulkan";
/** Card of the machine, as detected. */
export type VoiceGpuCard =
  | { vendor: "nvidia"; name: string; computeCapability: number }
  | { vendor: "amd" | "intel"; name: string };

/** One file of a model. */
export interface VoiceModelFile {
  name: string;
  bytes: number;
  sha256: string;
}

/** One model of the catalogue. */
export interface VoiceModel {
  id: string;
  engine: VoiceLocalEngine;
  /** Folder inside `externals`. */
  folder: string;
  /** Address the file names are appended to. */
  url: string;
  files: readonly VoiceModelFile[];
  bytes: number;
  params: number;
  license: string;
  /** Number of languages, when the model states it. */
  languages?: number;
}

/** A pinned npm archive. */
export interface VoicePackage {
  name: string;
  version: string;
  sha512: string;
}

/** Packages of one engine. */
export interface VoiceEnginePackages {
  wrapper: VoicePackage;
  platforms: Readonly<Record<string, VoicePackage>>;
}

/** Graphics pack of one platform and driver. */
export interface VoiceGpuPack extends VoicePackage {
  unpackedBytes: number;
}

/** A model as `GET /voice/models` answers it. */
export interface VoiceModelView {
  id: string;
  engine: VoiceLocalEngine;
  bytes: number;
  params: number;
  languages?: number;
  license: string;
  state: VoiceInstallState;
  recommended: boolean;
  active: boolean;
}

/** What `GET /voice/gpu` answers. */
export interface VoiceGpuView {
  card: VoiceGpuCard | null;
  /** Drivers the card takes, the preferred one first. */
  variants: VoiceGpuVariant[];
  /** Unpacked size of the pack of the first driver. */
  sizeBytes?: number;
  enabled: boolean;
  variant: VoiceGpuVariant | "";
  state: VoiceInstallState["state"];
  /** Share of the running install, 0 to 1. */
  progress?: number;
  /** Drivers that did not install or load, and why. */
  failures: { variant: VoiceGpuVariant; reason: string }[];
}

/** Whisper models: `[id, file, bytes, parameters, sha256]`, from the DSH catalogue. */
const WHISPER: ReadonlyArray<readonly [WhisperModelId, string, number, number, string]> = [
  ["tiny", "ggml-tiny.bin", 77691713, 39_000_000, "be07e048e1e599ad46341c8d2a135645097a538221678b7acdd1b1919c6e1b21"],
  ["base", "ggml-base.bin", 147951465, 74_000_000, "60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe"],
  ["small", "ggml-small.bin", 487601967, 244_000_000, "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b"],
  ["medium", "ggml-medium.bin", 1533763059, 769_000_000, "6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208"],
  ["large", "ggml-large-v3.bin", 3095033483, 1_550_000_000, "64d182b440b98d5203c4f9bd541544d84c605196c4f7b845dfa11fb23594d1e2"],
  ["turbo", "ggml-large-v3-turbo.bin", 1624555275, 809_000_000, "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69"],
];

const PARAKEET_FILES: readonly VoiceModelFile[] = [
  { name: "encoder.int8.onnx", bytes: 653312901, sha256: "269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8" },
  { name: "decoder.int8.onnx", bytes: 11845274, sha256: "0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5" },
  { name: "joiner.int8.onnx", bytes: 6355277, sha256: "cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98" },
  { name: "tokens.txt", bytes: 93939, sha256: "d58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d" },
];

/** Wrapper of each engine and its package for each platform, as `platform-arch`. SHA-512 in hex. */
export const VOICE_ENGINE_PACKAGES: Readonly<Record<VoiceLocalEngine, VoiceEnginePackages>> = {
  whisper: {
    wrapper: { name: "@fugood/whisper.node", version: "1.2.0-rc.1", sha512: "7f79ddbdcdc6ccd39c65691d208fa8c3c6c354504b7140578e7bd3440c91a9f59f763d321437fc79f2dac0fe41cc33d1744643a302b3273e77ee4e1dabee997b" },
    platforms: {
      "linux-x64": { name: "@fugood/node-whisper-linux-x64", version: "1.2.0-rc.1", sha512: "f1ac61cb65e4c2d425a293dc91a5e66009e6b792423523aa82dc9717adf2cc767ef3406d4f68d18b853050d94a8872feb081d73bf548b04ae53324d2b6c7f703" },
      "linux-arm64": { name: "@fugood/node-whisper-linux-arm64", version: "1.2.0-rc.1", sha512: "51b26ec9010bd07cdf0f41126582403bfeadf811352027abb0bea33a980690b80e22add0f1543a73644a93c3c325d21b7f31063c02509640c78fb3896d5de323" },
      "win32-x64": { name: "@fugood/node-whisper-win32-x64", version: "1.2.0-rc.1", sha512: "801394d28b441943355da4fb120824e368833ee4fc675f6a1756e51add46cc14f9a86e44969a2c419545208fe3a512030e5d7903a6788a922b2eb7aa2f66e664" },
      "win32-arm64": { name: "@fugood/node-whisper-win32-arm64", version: "1.2.0-rc.1", sha512: "e7ab13ed4aaf997b1b2636d98db0ad88260474b2a4d3d23be7558679edbf47c02d3b52ad005d4868d67ec5f94485bf6461156a28627f9aa14abc5ead365118c0" },
      "darwin-x64": { name: "@fugood/node-whisper-darwin-x64", version: "1.2.0-rc.1", sha512: "872d7d9052c7b6b6681758baf639bbd8f1fd57df89a61841319b12632d90032f0560a6a31c419e3e0c8b82a4f8066ef58879a4cf734bae3774d079c8b408b75e" },
      "darwin-arm64": { name: "@fugood/node-whisper-darwin-arm64", version: "1.2.0-rc.1", sha512: "ec12682aa2e95614dee86bddacb2c600afe05f5dfccd404ef9f628c6f2a39c12feb2319f3c7782563c5d0d6ae8e3e7f797a216d5105d338b1c5b4e29d8d37542" },
    },
  },
  parakeet: {
    wrapper: { name: "sherpa-onnx-node", version: "2.0.4", sha512: "540c29d6fb208c51fb93d3b22e202574aba3cc4196edf52a5f104b8187f1200e2742824be6c1dba6e300fb17d3d1ba3a5c822538c3d050c4c769547debef8184" },
    platforms: {
      "linux-x64": { name: "sherpa-onnx-linux-x64", version: "2.0.4", sha512: "8cdd990fcce0ed634b26d13dfaa072b7243aa24ca9a4411f9e3399604d9d4502f57cb95f0b0a40f78cb65b546817df5d23a2b16076a7bd620b22ab348ec45205" },
      "linux-arm64": { name: "sherpa-onnx-linux-arm64", version: "2.0.4", sha512: "8a8bb66f17f0944850fa6c790f8e1d04bdd1b6991919d3e6a4552b344cb6c0e45945524764a488e28f86c9a7d6c3f2240a9445f5e086199b453342b5371e9e30" },
      "win32-x64": { name: "sherpa-onnx-win-x64", version: "2.0.4", sha512: "2dfd40d8aa6095bba21a91836589999ac0a6a39d95ce92890ffdd45366466ef6b5bf1d9276b3b2eab7a0493244279faa2d2f9ec894d867a3bbf20c163453d1de" },
      "darwin-x64": { name: "sherpa-onnx-darwin-x64", version: "2.0.4", sha512: "e71cbb100787113331ba6a6f1fd5d5342bba39b2bd4ae49daa0614a14ef73afdcf38087b54cd1ac541a33eb7de9d1add7e4a2899cb368da4e0e3c36f1da99ad5" },
      "darwin-arm64": { name: "sherpa-onnx-darwin-arm64", version: "2.0.4", sha512: "b3835c914d875c1f9c7565442cc9d219c4c4ccf5170789471a2a44488b825a751db0b584ebc6261aec5ccf2920696a9c8b9b87169d92cddd7d611723b1202fe1" },
    },
  },
};

/** Graphics packs of Whisper, as `platform-arch` then variant, with their unpacked size. */
export const VOICE_GPU_PACKS: Readonly<Record<string, Partial<Record<VoiceGpuVariant, VoiceGpuPack>>>> = {
  "linux-x64": {
    cuda: { name: "@fugood/node-whisper-linux-x64-cuda", version: "1.2.0-rc.1", sha512: "4da3e0ec11632d48d5d3e1fd0bbfbc47c5db3b45d0f9509fe19166278ba1b1eec01d8977144045514d8b8468fa991796a1b7a2c94c23e0756050e3193586905e", unpackedBytes: 210297625 },
    vulkan: { name: "@fugood/node-whisper-linux-x64-vulkan", version: "1.2.0-rc.1", sha512: "94e292bec821bf8aaa75697b3cea49d4df1706cd61fa0621d18a46323d17973dba4d8279ecba22e74f0774fd8f851b21c9e23d8dfb0e8dc8c13bdc096f7968e6", unpackedBytes: 38117335 },
  },
  "win32-x64": {
    cuda: { name: "@fugood/node-whisper-win32-x64-cuda", version: "1.2.0-rc.1", sha512: "94948ee8b4419acdb5d151cccb910e02d808e1159ad345942a33e67ef657e8e6168d72d606d9bc24336e231aa6098c6e49e20a6e77ea05477605cb2e52218e20", unpackedBytes: 130099840 },
    vulkan: { name: "@fugood/node-whisper-win32-x64-vulkan", version: "1.2.0-rc.1", sha512: "a5b52c9a241564c7e31b6abc1662ed01f40aca23ebb423c78b86b203a85b1f3e77c0db5314585f03614a7390d175ab9c822da3625aba65624081f6b61ecf51eb", unpackedBytes: 38637704 },
  },
};

const HF_WHISPER = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/";
const HF_PARAKEET =
  "https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/resolve/47ae16ffe8296c615b38407145d645adf5f9e8c0/";

/** The models, the six of Whisper and Parakeet. */
export const VOICE_MODELS: readonly VoiceModel[] = [
  ...WHISPER.map(
    ([id, name, bytes, params, sha256]): VoiceModel => ({
      id,
      engine: "whisper",
      folder: `models/whisper/${id}`,
      url: HF_WHISPER,
      files: [{ name, bytes, sha256 }],
      bytes,
      params,
      license: "MIT",
    })
  ),
  {
    id: PARAKEET_MODEL_ID,
    engine: "parakeet",
    folder: `models/parakeet/${PARAKEET_MODEL_ID}`,
    url: HF_PARAKEET,
    files: PARAKEET_FILES,
    bytes: PARAKEET_FILES.reduce((total, file) => total + file.bytes, 0),
    params: 600_000_000,
    license: "CC-BY-4.0",
    languages: 25,
  },
];

/** Languages Parakeet finds by itself; the recommendation prefers it only for these. */
const PARAKEET_LANGUAGES = new Set(
  "bg hr cs da nl en et fi fr de el hu it lv lt mt pl pt ro sk sl es sv ru uk".split(" ")
);

/**
 * @description The drivers a card takes, the preferred one first
 * @param {VoiceGpuCard | null} card - the card of the machine.
 * @return {VoiceGpuVariant[]} empty without a card.
 */
export function gpuVariants(card: VoiceGpuCard | null | undefined): VoiceGpuVariant[] {
  if (!card) return [];
  return card.vendor === "nvidia" && card.computeCapability >= 6.1 ? ["cuda", "vulkan"] : ["vulkan"];
}

/**
 * @description Reads `nvidia-smi --query-gpu=name,compute_cap --format=csv,noheader`
 * @param {string} output - what the program printed.
 * @return {VoiceGpuCard | null} the weakest card listed, or `null`.
 */
export function parseNvidiaSmi(output: string): VoiceGpuCard | null {
  const cards = output.split(/\r?\n/).flatMap((line) => {
    const [name = "", capability = ""] = line.split(",").map((part) => part.trim());
    const computeCapability = Number(capability);
    return name && capability && Number.isFinite(computeCapability)
      ? [{ vendor: "nvidia" as const, name, computeCapability }]
      : [];
  });
  return cards.sort((left, right) => left.computeCapability - right.computeCapability)[0] ?? null;
}

/**
 * @description Reads `lspci -mm` for an AMD or Intel card
 * @param {string} output - what the program printed.
 * @return {VoiceGpuCard | null} the first one, or `null`.
 */
export function parseLspci(output: string): VoiceGpuCard | null {
  const line = output
    .split(/\r?\n/)
    .find((row) => /VGA compatible controller|3D controller/i.test(row) && /AMD|ATI\b|Intel/i.test(row));
  if (!line) return null;
  // The class and the maker are quoted too; the name of the device is the third quoted field.
  const quoted = [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
  return { vendor: /AMD|ATI\b/i.test(line) ? "amd" : "intel", name: quoted[2] ?? line };
}

/**
 * @description The model recommended for this machine
 * @summary A small machine gets `base`, a machine with a card `turbo`, a language Parakeet
 * covers Parakeet, any other `small`.
 * @param {object} machine - memory in bytes, cores, the card and the BCP-47 language.
 * @return {string} the id of one model.
 */
export function recommendModel(machine: {
  totalRamBytes: number;
  cpuCores: number;
  card?: VoiceGpuCard | null;
  locale?: string;
}): string {
  if (machine.totalRamBytes < 8 * 1024 ** 3 || machine.cpuCores < 4) return "base";
  if (gpuVariants(machine.card).length) return "turbo";
  const language = (machine.locale ?? "").split(/[-_.]/)[0]?.toLowerCase() ?? "";
  return PARAKEET_LANGUAGES.has(language) ? PARAKEET_MODEL_ID : "small";
}
