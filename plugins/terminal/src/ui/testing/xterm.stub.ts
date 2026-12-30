// Shared xterm test double: every spec that mounts the emulator mocks xterm with this module.
export class Terminal {
  static instances: Terminal[] = [];
  options: Record<string, unknown> = {};
  cols = 80;
  rows = 24;
  textarea?: HTMLTextAreaElement;
  writes: string[] = [];
  resets = 0;
  keyHandler: ((event: KeyboardEvent) => boolean) | null = null;
  readonly parser = {
    registerOscHandler: () => ({ dispose: () => undefined }),
  };
  private readonly listeners = new Set<(data: string) => void>();

  constructor(options: Record<string, unknown> = {}) {
    this.options = { ...options };
    Terminal.instances.push(this);
  }

  loadAddon(): void {
    // no addon state needed
  }

  open(parent: HTMLElement): void {
    const textarea = document.createElement("textarea");
    textarea.className = "xterm-helper-textarea";
    parent.appendChild(textarea);
    this.textarea = textarea;
  }

  /** Kept so a test can finish a replay by hand. */
  written: Array<() => void> = [];
  holdWrites = false;

  write(data: string, done?: () => void): void {
    this.writes.push(data);
    if (!done) return;
    if (this.holdWrites) this.written.push(done);
    else done();
  }

  registerLinkProvider(): { dispose(): void } {
    return { dispose: () => undefined };
  }

  hasSelection(): boolean {
    return false;
  }

  getSelection(): string {
    return "";
  }

  reset(): void {
    this.resets += 1;
    this.writes = [];
  }

  resize(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
  }

  attachCustomKeyEventHandler(
    handler: (event: KeyboardEvent) => boolean
  ): void {
    this.keyHandler = handler;
  }

  onData(listener: (data: string) => void): { dispose(): void } {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  onRender(): { dispose(): void } {
    return { dispose: () => undefined };
  }

  focus(): void {
    // no focus in jsdom
  }

  dispose(): void {
    // no resources to release
  }

  input(): void {
    // not exercised by the host specs
  }
}

export class FitAddon {
  proposeDimensions(): { cols: number; rows: number } {
    return { cols: 80, rows: 24 };
  }
}
