/**
 * @module harness-genui/shared/engines
 * @description The fixed list of lazily installed rendering engines and their wire contracts
 * @summary A fixed list: the server downloads exactly these archives, compares each pinned
 * SHA-512 before opening it and keeps only the listed files. Nothing a screen, a request or a
 * model sends becomes part of the list. Pure: no Node and no Angular type.
 */

/**
 * @description Name of the update source of the install job of the engines
 * @summary Its one item is `all`: a page that observes it receives each job change as a piece.
 * @const GENUI_ENGINE_UPDATES
 * @category GenUI
 */
export const GENUI_ENGINE_UPDATES = "GenuiEngine";

/** Identifier of one rendering engine. */
export type GenuiEngineId = "mermaid" | "three" | "maplibre";

/** One file kept from an archive. */
export interface GenuiEngineFile {
  /** Flat name under which the server keeps and serves the file. */
  readonly name: string;
  /** Path inside the package (under `package/` in the archive). */
  readonly path: string;
}

/** One archive of an engine. */
export interface GenuiEnginePackage {
  readonly name: string;
  readonly version: string;
  /** Fixed archive address; a redirect is refused. */
  readonly url: string;
  /** `sha512-<base64>` of the archive. */
  readonly integrity: string;
  readonly files: readonly GenuiEngineFile[];
}

/** One engine of the fixed list. */
export interface GenuiEngine {
  readonly id: GenuiEngineId;
  /** Version of the archive; it names the install folder. */
  readonly version: string;
  /** Bytes downloaded to install it. */
  readonly bytes: number;
  readonly host: string;
  readonly licence: string;
  readonly packages: readonly GenuiEnginePackage[];
}

/** State of one engine on this server. `damaged` means a kept file no longer matches the marker. */
export type GenuiEngineState = "absent" | "installing" | "installed" | "damaged";

/** A servable file of an engine, with the package it belongs to. */
export interface GenuiEngineModule extends GenuiEngineFile {
  readonly package: string;
}

/** One row of `GET /genui/engines`. */
export interface GenuiEngineSummary {
  readonly id: GenuiEngineId;
  readonly version: string;
  readonly state: GenuiEngineState;
  readonly bytes: number;
  readonly host: string;
  readonly licence: string;
  readonly files: readonly GenuiEngineModule[];
}

/** Why the install failed. */
export type GenuiEngineFailureCode =
  | "integrity"
  | "network"
  | "too-large"
  | "timeout"
  | "failed";

/** State of the single install job, also the piece of each update that tells a change of it. */
export interface GenuiEngineJob {
  /** Engine of the job; `null` when no job ran. */
  readonly id: GenuiEngineId | null;
  readonly state: "idle" | "downloading" | "verifying" | "installing" | "ready" | "failed";
  /** From 0 to 1, while downloading. */
  readonly progress?: number;
  /** Why it failed. */
  readonly code?: GenuiEngineFailureCode;
}

/** Answer of `DELETE /genui/engines/:id`. */
export interface GenuiEngineRemoval {
  readonly id: GenuiEngineId;
  readonly state: GenuiEngineState;
}

/** Most bytes one engine may take, downloaded or unpacked. */
export const GENUI_ENGINE_MAX_BYTES = 134217728;

/** Longest install of one engine. */
export const GENUI_ENGINE_TIMEOUT_MS = 600000;

/**
 * @description The rendering engines of the generated UI, pinned by version and SHA-512
 * @summary Mermaid, Three.js (the classic UMD build, still shipped by 0.160.0) and MapLibre with
 * its control stylesheet. The files are kept flat under the names the client loader requests.
 * @const GENUI_ENGINES
 */
export const GENUI_ENGINES: readonly GenuiEngine[] = [
  {
    id: "mermaid",
    version: "11.17.2",
    bytes: 17796365,
    host: "registry.npmjs.org",
    licence: "MIT",
    packages: [
      {
        name: "mermaid",
        version: "11.17.2",
        url: "https://registry.npmjs.org/mermaid/-/mermaid-11.17.2.tgz",
        integrity:
          "sha512-V6K3C8EBdEsPFZXSKMJe6ppQOENxuHARr9GvHX4hh47lAbhMRD9qf4oEK7LoaRQxULMa80/qt5gHO73aCleBBg==",
        files: [{ name: "mermaid.js", path: "dist/mermaid.min.js" }],
      },
    ],
  },
  {
    id: "three",
    version: "0.160.0",
    bytes: 9405899,
    host: "registry.npmjs.org",
    licence: "MIT",
    packages: [
      {
        name: "three",
        version: "0.160.0",
        url: "https://registry.npmjs.org/three/-/three-0.160.0.tgz",
        integrity:
          "sha512-DLU8lc0zNIPkM7rH5/e1Ks1Z8tWCGRq6g8mPowdDJpw1CFBJMU7UoJjC6PefXW7z//SSl0b2+GCw14LB+uDhng==",
        files: [{ name: "three.js", path: "build/three.min.js" }],
      },
    ],
  },
  {
    id: "maplibre",
    version: "4.7.1",
    bytes: 7989733,
    host: "registry.npmjs.org",
    licence: "BSD-3-Clause",
    packages: [
      {
        name: "maplibre-gl",
        version: "4.7.1",
        url: "https://registry.npmjs.org/maplibre-gl/-/maplibre-gl-4.7.1.tgz",
        integrity:
          "sha512-lgL7XpIwsgICiL82ITplfS7IGwrB1OJIw/pCvprDp2dhmSSEBgmPzYRvwYYYvJGJD7fxUv1Tvpih4nZ6VrLuaA==",
        files: [
          { name: "maplibre.js", path: "dist/maplibre-gl.js" },
          { name: "maplibre.css", path: "dist/maplibre-gl.css" },
        ],
      },
    ],
  },
];

/** Translation keys naming each engine in the settings screen. */
export const GENUI_ENGINE_LABEL_KEYS: Readonly<
  Record<GenuiEngineId, { readonly name: string; readonly description: string }>
> = {
  mermaid: {
    name: "settings.genui.engines.item.mermaid.name",
    description: "settings.genui.engines.item.mermaid.description",
  },
  three: {
    name: "settings.genui.engines.item.three.name",
    description: "settings.genui.engines.item.three.description",
  },
  maplibre: {
    name: "settings.genui.engines.item.maplibre.name",
    description: "settings.genui.engines.item.maplibre.description",
  },
};

/** Client side of the `/genui/engines` routes, the only way the settings screen follows the install. */
export interface IGenuiEnginesTransport {
  /** List the engines and their state. */
  list(signal?: AbortSignal): Promise<readonly GenuiEngineSummary[]>;
  /**
   * Follow the install job: the present state, then each change. The update with no piece reads
   * the job by its route; a piece gives it. Resolves when the caller aborts.
   */
  events(onJob: (job: GenuiEngineJob) => void, signal?: AbortSignal): Promise<void>;
  /** Start one install, or join the running one of the same engine. */
  install(id: GenuiEngineId, signal?: AbortSignal): Promise<GenuiEngineJob>;
  /** Cancel the running install. */
  cancel(id: GenuiEngineId, signal?: AbortSignal): Promise<GenuiEngineJob>;
  /** Remove an installed engine. */
  remove(id: GenuiEngineId, signal?: AbortSignal): Promise<GenuiEngineRemoval>;
}
