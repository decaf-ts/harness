import type {
  DriverHandler,
  IBrowserDriver,
  IBrowserLaunchOptions,
  ICdpSession,
  IDriverBrowser,
  IDriverPage,
} from "../../../../../plugins/browser/src/backend/browser/driver";

export type Reply = (method: string, params?: Record<string, unknown>) => unknown;

class Emitter {
  private readonly handlers = new Map<string, DriverHandler[]>();
  on = (event: string, handler: DriverHandler): void => {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
  };
  off = (event: string, handler: DriverHandler): void => {
    this.handlers.set(event, (this.handlers.get(event) ?? []).filter((entry) => entry !== handler));
  };
  emit = (event: string, payload?: unknown): void => {
    for (const handler of this.handlers.get(event) ?? []) handler(payload);
  };
  count = (event: string): number => (this.handlers.get(event) ?? []).length;
}

/** Protocol session that records what it is sent. */
export class FakeSession extends Emitter implements ICdpSession {
  readonly sent: { method: string; params?: Record<string, unknown> }[] = [];
  detached = false;
  constructor(readonly reply: Reply) {
    super();
  }
  async send(method: string, params?: Record<string, unknown>): Promise<any> {
    this.sent.push({ method, ...(params ? { params } : {}) });
    const answer = await this.reply(method, params);
    if (answer instanceof Error) throw answer;
    return answer ?? {};
  }
  async detach(): Promise<void> {
    this.detached = true;
  }
  /** Parameters of every command of one method. */
  of(method: string): (Record<string, unknown> | undefined)[] {
    return this.sent.filter((entry) => entry.method === method).map((entry) => entry.params);
  }
}

/** A page whose window is `frame` larger than its content, as a real headless window is. */
export class FakePage extends Emitter implements IDriverPage {
  private address = "about:blank";
  private closed = false;
  readonly window = { w: 1280, h: 1043 };
  readonly frame = { w: 0, h: 87 };
  readonly sessions: FakeSession[] = [];
  readonly main = { main: true };
  readonly keyboard = {
    down: jest.fn(async () => undefined),
    up: jest.fn(async () => undefined),
    press: jest.fn(async () => undefined),
    type: jest.fn(async () => undefined),
  };
  goto = jest.fn(async (url: string) => this.land(url));
  goBack = jest.fn(async () => undefined);
  goForward = jest.fn(async () => undefined);
  reload = jest.fn(async () => undefined);
  bringToFront = jest.fn(async () => undefined);
  constructor(readonly answer: Reply = () => undefined) {
    super();
  }
  url = (): string => this.address;
  title = async (): Promise<string> => `Title of ${this.address}`;
  mainFrame = (): unknown => this.main;
  isClosed = (): boolean => this.closed;
  waitForNavigation = async (): Promise<unknown> => undefined;
  async close(): Promise<void> {
    this.closed = true;
    this.emit("close");
  }
  async evaluate(_fn: unknown): Promise<any> {
    return undefined;
  }
  /** The main frame moves to an address. */
  land(url: string): void {
    this.address = url;
    this.emit("framenavigated", this.main);
  }
  async createCDPSession(): Promise<FakeSession> {
    const session = new FakeSession((method, params) => this.answer(method, params) ?? this.windowReply(method, params));
    this.sessions.push(session);
    return session;
  }
  private windowReply(method: string, params?: Record<string, unknown>): unknown {
    if (method === "Browser.getWindowForTarget") return { windowId: 1 };
    if (method === "Browser.getWindowBounds") return { bounds: { width: this.window.w, height: this.window.h } };
    if (method === "Browser.setWindowBounds") {
      const bounds = params?.["bounds"] as { width: number; height: number };
      Object.assign(this.window, { w: bounds.width, h: bounds.height });
      return {};
    }
    if (method === "Runtime.evaluate" && params?.["expression"] === "[innerWidth, innerHeight]") {
      return { result: { value: [this.window.w - this.frame.w, this.window.h - this.frame.h] } };
    }
    if (method === "Page.getNavigationHistory") return { currentIndex: 0, entries: [{ id: 1 }] };
    if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "main" } } };
    return undefined;
  }
}

export class FakeBrowser implements IDriverBrowser {
  connected = true;
  readonly version = "158.0.8127.18";
  readonly pages: FakePage[] = [];
  private onPageHandler: ((page: IDriverPage) => void) | undefined;
  close = jest.fn(async () => {
    this.connected = false;
  });
  kill = jest.fn();
  constructor(
    readonly options: IBrowserLaunchOptions,
    private readonly answer?: Reply
  ) {}
  async newPage(): Promise<FakePage> {
    return this.open();
  }
  onPage(handler: (page: IDriverPage) => void): void {
    this.onPageHandler = handler;
  }
  /** Opens a page, as the browser does for a popup. */
  open(): FakePage {
    const page = new FakePage(this.answer);
    this.pages.push(page);
    this.onPageHandler?.(page);
    return page;
  }
}

/** Driver that starts pretended browsers and keeps them for inspection. */
export class FakeDriver implements IBrowserDriver {
  readonly launches: IBrowserLaunchOptions[] = [];
  readonly browsers: FakeBrowser[] = [];
  failure: Error | undefined;
  constructor(private readonly answer?: Reply) {}
  async launch(options: IBrowserLaunchOptions): Promise<FakeBrowser> {
    this.launches.push(options);
    if (this.failure) throw this.failure;
    const browser = new FakeBrowser(options, this.answer);
    this.browsers.push(browser);
    return browser;
  }
}

/** Launch settings used by the tests. */
export const launchConfig = {
  executablePath: async () => "/usr/bin/google-chrome",
  headless: true,
  noSandbox: false,
  viewport: { width: 1280, height: 900 },
  maxContextDeltas: 8,
};

export async function eventually(check: () => void | Promise<void>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }
}
