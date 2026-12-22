/**
 * @module harness-browser/backend/install/installer
 * @description Contract between the install job and the program that downloads the browser.
 */

/** Options of one download. */
export interface IChromeInstallOptions {
  /** Folder of the browser version; everything is written inside it. */
  readonly directory: string;
  /** Largest archive accepted, in bytes. */
  readonly maxBytes: number;
  /** Aborting it stops every process of the download. */
  readonly signal: AbortSignal;
  /** Download progress of the browser archive, between 0 and 1. */
  onProgress(progress: number): void;
  /** The archive is complete and is being extracted. */
  onExtracting(): void;
}

/** Downloads and extracts the portable browser build. */
export interface IChromeInstaller {
  /**
   * Settles once no process of the download is left.
   *
   * @throws {BrowserInstallError} when the download fails or is larger than allowed.
   */
  install(options: IChromeInstallOptions): Promise<void>;
}
