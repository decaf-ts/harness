/**
 * @module harness-files/shared/extras
 * @description The optional extras of the files panel and their wire contracts.
 * @summary A fixed list (door 7): the server downloads exactly these archives,
 * compares each SHA-512 before opening it and keeps only the listed files.
 * `name` is the flat name of a kept file in `GET /files/extras/:id/files/:name`;
 * `path` is its place inside the package, which the client uses to resolve bare
 * and relative imports. Pure: no Node and no Angular type.
 */

/**
 * @description Name of the update source of the install job of the extras
 * @summary Its one item is `all`: a page that observes it receives each job change as a piece.
 * @const FILES_EXTRA_UPDATES
 * @category Files
 */
export const FILES_EXTRA_UPDATES = "FilesExtra";

/** Identifier of one extra. */
export type FilesExtraId =
  | "languages"
  | "pdf"
  | "word"
  | "powerpoint"
  | "sheets"
  | "mermaid";

/** One file kept from an archive. */
export interface FilesExtraFile {
  /** Flat name under which the server keeps and serves the file. */
  readonly name: string;
  /** Path inside the package (under `package/` in the archive). */
  readonly path: string;
}

/** One archive of an extra. */
export interface FilesExtraPackage {
  readonly name: string;
  readonly version: string;
  /** Fixed archive address; a redirect is refused. */
  readonly url: string;
  /** `sha512-<base64>` of the archive. */
  readonly integrity: string;
  readonly files: readonly FilesExtraFile[];
}

/** One extra of the fixed list. */
export interface FilesExtra {
  readonly id: FilesExtraId;
  /** Version of this list entry; it names the install folder. */
  readonly version: string;
  /** Bytes downloaded to install it. */
  readonly bytes: number;
  readonly host: string;
  readonly licence: string;
  readonly packages: readonly FilesExtraPackage[];
}

/**
 * State of one extra on this server. `damaged` means a kept file no longer
 * matches the install marker, so it has to be installed again.
 */
export type FilesExtraState = "absent" | "installing" | "installed" | "damaged";

/** A servable file of an extra, with the package it belongs to. */
export interface FilesExtraModule extends FilesExtraFile {
  readonly package: string;
}

/** One row of `GET /files/extras`. */
export interface FilesExtraSummary {
  readonly id: FilesExtraId;
  readonly version: string;
  readonly state: FilesExtraState;
  readonly bytes: number;
  readonly host: string;
  readonly licence: string;
  readonly files: readonly FilesExtraModule[];
}

/** State of the single install job, also the piece of each update that tells a change of it. */
export interface FilesExtraJob {
  /** Extra of the job; `null` when no job ran. */
  readonly id: FilesExtraId | null;
  readonly state: "idle" | "downloading" | "verifying" | "installing" | "ready" | "failed";
  /** From 0 to 1, while downloading. */
  readonly progress?: number;
  /** Why it failed. */
  readonly code?: "integrity" | "network" | "too-large" | "timeout" | "failed";
}

/** Answer of `DELETE /files/extras/:id`. */
export interface FilesExtraRemoval {
  readonly id: FilesExtraId;
  readonly state: FilesExtraState;
}

/** Most bytes one extra may take, downloaded or unpacked. */
export const FILES_EXTRA_MAX_BYTES = 134217728;

/** Longest install of one extra. */
export const FILES_EXTRA_TIMEOUT_MS = 600000;

/**
 * Client side of the `/files/extras` routes, the only way the settings block and
 * the viewers reach the extras.
 */
export interface IFilesExtrasTransport {
  /** List the extras and their state. */
  list(signal?: AbortSignal): Promise<readonly FilesExtraSummary[]>;
  /**
   * Follow the install job: the present state, then each change. The update with no piece reads
   * the job by its route; a piece gives it. Resolves when the caller aborts.
   */
  events(onJob: (job: FilesExtraJob) => void, signal?: AbortSignal): Promise<void>;
  /** Start one install, or join the running one of the same extra. */
  install(id: FilesExtraId, signal?: AbortSignal): Promise<FilesExtraJob>;
  /** Cancel the running install. */
  cancel(id: FilesExtraId, signal?: AbortSignal): Promise<FilesExtraJob>;
  /** Remove an installed extra. */
  remove(id: FilesExtraId, signal?: AbortSignal): Promise<FilesExtraRemoval>;
  /** Bytes of one listed file of an installed extra. */
  file(id: FilesExtraId, name: string, signal?: AbortSignal): Promise<Blob>;
}

/** Translation keys naming each extra and what it opens. */
export const FILES_EXTRA_LABEL_KEYS: Readonly<
  Record<FilesExtraId, { readonly name: string; readonly description: string }>
> = {
  languages: {
    name: "harness.files.extras.item.languages.name",
    description: "harness.files.extras.item.languages.description",
  },
  pdf: {
    name: "harness.files.extras.item.pdf.name",
    description: "harness.files.extras.item.pdf.description",
  },
  word: {
    name: "harness.files.extras.item.word.name",
    description: "harness.files.extras.item.word.description",
  },
  powerpoint: {
    name: "harness.files.extras.item.powerpoint.name",
    description: "harness.files.extras.item.powerpoint.description",
  },
  sheets: {
    name: "harness.files.extras.item.sheets.name",
    description: "harness.files.extras.item.sheets.description",
  },
  mermaid: {
    name: "harness.files.extras.item.mermaid.name",
    description: "harness.files.extras.item.mermaid.description",
  },
};

/** The extras of the panel. */
export const FILES_EXTRAS: readonly FilesExtra[] = [
  {
    id: "languages",
    version: "1",
    bytes: 800412,
    host: "registry.npmjs.org",
    licence: "MIT",
    packages: [
      {
        name: "@codemirror/legacy-modes",
        version: "6.5.4",
        url: "https://registry.npmjs.org/@codemirror/legacy-modes/-/legacy-modes-6.5.4.tgz",
        integrity:
          "sha512-/cZr6qZyl08iYNLGsJ862CXXNI51LryRFRE40ejgoIjXZz0C1rGkD3/Ek5jM/8w1ceRjqtt4qx/KLMh4zBTgew==",
        files: [
        { name: "legacy-clike.js", path: "mode/clike.js" },
        { name: "legacy-clojure.js", path: "mode/clojure.js" },
        { name: "legacy-cmake.js", path: "mode/cmake.js" },
        { name: "legacy-css.js", path: "mode/css.js" },
        { name: "legacy-diff.js", path: "mode/diff.js" },
        { name: "legacy-dockerfile.js", path: "mode/dockerfile.js" },
        { name: "legacy-erlang.js", path: "mode/erlang.js" },
        { name: "legacy-go.js", path: "mode/go.js" },
        { name: "legacy-groovy.js", path: "mode/groovy.js" },
        { name: "legacy-haskell.js", path: "mode/haskell.js" },
        { name: "legacy-javascript.js", path: "mode/javascript.js" },
        { name: "legacy-julia.js", path: "mode/julia.js" },
        { name: "legacy-lua.js", path: "mode/lua.js" },
        { name: "legacy-nginx.js", path: "mode/nginx.js" },
        { name: "legacy-pascal.js", path: "mode/pascal.js" },
        { name: "legacy-perl.js", path: "mode/perl.js" },
        { name: "legacy-powershell.js", path: "mode/powershell.js" },
        { name: "legacy-properties.js", path: "mode/properties.js" },
        { name: "legacy-protobuf.js", path: "mode/protobuf.js" },
        { name: "legacy-pug.js", path: "mode/pug.js" },
        { name: "legacy-python.js", path: "mode/python.js" },
        { name: "legacy-r.js", path: "mode/r.js" },
        { name: "legacy-ruby.js", path: "mode/ruby.js" },
        { name: "legacy-rust.js", path: "mode/rust.js" },
        { name: "legacy-sass.js", path: "mode/sass.js" },
        { name: "legacy-shell.js", path: "mode/shell.js" },
        { name: "legacy-simple-mode.js", path: "mode/simple-mode.js" },
        { name: "legacy-sql.js", path: "mode/sql.js" },
        { name: "legacy-stex.js", path: "mode/stex.js" },
        { name: "legacy-stylus.js", path: "mode/stylus.js" },
        { name: "legacy-swift.js", path: "mode/swift.js" },
        { name: "legacy-tcl.js", path: "mode/tcl.js" },
        { name: "legacy-toml.js", path: "mode/toml.js" },
        { name: "legacy-vb.js", path: "mode/vb.js" },
        { name: "legacy-vhdl.js", path: "mode/vhdl.js" },
        { name: "legacy-xml.js", path: "mode/xml.js" },
        { name: "legacy-yaml.js", path: "mode/yaml.js" },
        ],
      },
      {
        name: "@codemirror/lang-markdown",
        version: "6.5.3",
        url: "https://registry.npmjs.org/@codemirror/lang-markdown/-/lang-markdown-6.5.3.tgz",
        integrity:
          "sha512-gNfFYi5jS6JkWD5kLW3cXB3g2uMYec9wzjYurMLDHeB0P2Ppc/Qe8UtDv7EBR5BzPQbkaW3/50+7qLtS//1Pqw==",
        files: [
        { name: "lang-markdown.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@codemirror/lang-html",
        version: "6.4.12",
        url: "https://registry.npmjs.org/@codemirror/lang-html/-/lang-html-6.4.12.tgz",
        integrity:
          "sha512-pw2ReWKUqSkbvh76RAT4NYxiogRu+PWkR2ukAwO9uOgrm8uipkzjtKKtNpyeAQwHOqxEeSvAXZ6vr3AfyB9y/w==",
        files: [
        { name: "lang-html.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@codemirror/lang-css",
        version: "6.3.1",
        url: "https://registry.npmjs.org/@codemirror/lang-css/-/lang-css-6.3.1.tgz",
        integrity:
          "sha512-kr5fwBGiGtmz6l0LSJIbno9QrifNMUusivHbnA1H6Dmqy4HZFte3UAICix1VuKo0lMPKQr2rqB+0BkKi/S3Ejg==",
        files: [
        { name: "lang-css.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@codemirror/lang-php",
        version: "6.0.2",
        url: "https://registry.npmjs.org/@codemirror/lang-php/-/lang-php-6.0.2.tgz",
        integrity:
          "sha512-ZKy2v1n8Fc8oEXj0Th0PUMXzQJ0AIR6TaZU+PbDHExFwdu+guzOA4jmCHS1Nz4vbFezwD7LyBdDnddSJeScMCA==",
        files: [
        { name: "lang-php.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@codemirror/lang-vue",
        version: "0.1.3",
        url: "https://registry.npmjs.org/@codemirror/lang-vue/-/lang-vue-0.1.3.tgz",
        integrity:
          "sha512-QSKdtYTDRhEHCfo5zOShzxCmqKJvgGrZwDQSdbvCRJ5pRLWBS7pD/8e/tH44aVQT6FKm0t6RVNoSUWHOI5vNug==",
        files: [
        { name: "lang-vue.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@lezer/markdown",
        version: "1.8.3",
        url: "https://registry.npmjs.org/@lezer/markdown/-/markdown-1.8.3.tgz",
        integrity:
          "sha512-rI5BN6IpWmigtUPwvWvFck8/nptMhyYshEKCnyponMu8B+lBlt1d9rMbwHm4ejS+wd1fwd6P7hgAWZirfZ1lYg==",
        files: [
        { name: "lezer-markdown.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@lezer/html",
        version: "1.3.14",
        url: "https://registry.npmjs.org/@lezer/html/-/html-1.3.14.tgz",
        integrity:
          "sha512-eX9cwtLgt4q+C+M0ILnAf83PWkoF4OWijkk7sJmmnHhG/hZNKi4CHS1Fsk2xrvL3LkpaBokNuK7awwyL/Hc6kA==",
        files: [
        { name: "lezer-html.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@lezer/css",
        version: "1.3.9",
        url: "https://registry.npmjs.org/@lezer/css/-/css-1.3.9.tgz",
        integrity:
          "sha512-ZmzgvTOBdJWGIsY/ItAfN7UW8DV802oZG+jeG6E508SwEzz5YhuAajptpWPICvIyqYAD2+VjMdOS40GgGkyEOQ==",
        files: [
        { name: "lezer-css.js", path: "dist/index.js" },
        ],
      },
      {
        name: "@lezer/php",
        version: "1.0.6",
        url: "https://registry.npmjs.org/@lezer/php/-/php-1.0.6.tgz",
        integrity:
          "sha512-QJ2xNXPmsm/Z3IpThq8fnJrEIVpxhsIoj6GZBW0JYEd/l9zxpJZW216X4fzqQY4vgpdGIumypvI4uQjd4tnYtw==",
        files: [
        { name: "lezer-php.js", path: "dist/index.js" },
        ],
      },
    ],
  },
  {
    id: "pdf",
    version: "1",
    bytes: 8503425,
    host: "registry.npmjs.org",
    licence: "Apache-2.0",
    packages: [
      {
        name: "pdfjs-dist",
        version: "6.3.289",
        url: "https://registry.npmjs.org/pdfjs-dist/-/pdfjs-dist-6.3.289.tgz",
        integrity:
          "sha512-ZHjSVpDa3D6izMq8/04lvkhkATUmL9px6ChPaXc1k6nU2Mrhlg1/7F0bdUqCwUjw3NsPTfPZsMDUU6ZIcRaeQw==",
        files: [
        { name: "pdf.min.mjs", path: "build/pdf.min.mjs" },
        { name: "pdf.worker.min.mjs", path: "build/pdf.worker.min.mjs" },
        ],
      },
    ],
  },
  {
    id: "word",
    version: "1",
    bytes: 393272,
    host: "registry.npmjs.org",
    licence: "Apache-2.0, MIT or GPL-3.0-or-later",
    packages: [
      {
        name: "docx-preview",
        version: "0.4.1",
        url: "https://registry.npmjs.org/docx-preview/-/docx-preview-0.4.1.tgz",
        integrity:
          "sha512-Dv4g+LeE0swHpPvNC0lAT0YsR5Zq5pAxw7d3vHQ8EChBLgIrqqe9VPL5nVt2HBJap8bEZbXUI0TJob7kBeNU9w==",
        files: [
        { name: "docx-preview.min.js", path: "dist/docx-preview.min.js" },
        ],
      },
      {
        name: "jszip",
        version: "3.10.2",
        url: "https://registry.npmjs.org/jszip/-/jszip-3.10.2.tgz",
        integrity:
          "sha512-3l+rb15IOWtUhU0H5MFqES/T6Kh7abYwjosBey/vD6hDt8zoEffkSC5Ws5SGtgVw3gBx2NEbhTeSW1+kWkpyTQ==",
        files: [
        { name: "jszip.min.js", path: "dist/jszip.min.js" },
        ],
      },
    ],
  },
  {
    id: "powerpoint",
    version: "1",
    bytes: 687450,
    host: "registry.npmjs.org",
    licence: "Apache-2.0",
    packages: [
      {
        name: "@aiden0z/pptx-renderer",
        version: "1.2.4",
        url: "https://registry.npmjs.org/@aiden0z/pptx-renderer/-/pptx-renderer-1.2.4.tgz",
        integrity:
          "sha512-/4X/BApiknc/JM4nAWQRp5zrnA2GKSMv5r1u3XLsMvySw9DTQjyXIKRtltRsmIYfoN32tHGFnrSlGok7nFS60w==",
        files: [
        { name: "pptx-renderer.browser.es.js", path: "dist/aiden0z-pptx-renderer.browser.es.js" },
        ],
      },
    ],
  },
  {
    id: "sheets",
    version: "1",
    bytes: 2409319,
    host: "cdn.sheetjs.com",
    licence: "Apache-2.0",
    packages: [
      {
        name: "xlsx",
        version: "0.20.3",
        url: "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz",
        integrity:
          "sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==",
        files: [
        { name: "xlsx.full.min.js", path: "dist/xlsx.full.min.js" },
        ],
      },
    ],
  },
  {
    id: "mermaid",
    version: "1",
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
        files: [
          { name: "mermaid.min.js", path: "dist/mermaid.min.js" },
        ],
      },
    ],
  },
];
