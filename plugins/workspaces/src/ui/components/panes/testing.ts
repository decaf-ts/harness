/**
 * @module harness-workspaces/ui/components/panes/testing
 * @description The Workspace page for the specs: real services, chats, router and page stack over a false server.
 */
import { ElementRef, signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, RouteReuseStrategy, provideRouter } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular';
import { TranslateModule } from '@ngx-translate/core';
import { NgxMediaService, NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { vi } from 'vitest';
import { HARNESS_CHAT_ENGINE, provideHarnessChat } from '@decaf-ts/harness-chat/ui/shell';
import {
  DcfHarnessComposerInsertService,
  HARNESS_PROVIDERS_API,
  HARNESS_WORKSPACE_API,
  HARNESS_WORKSPACE_NOTICES,
  HARNESS_WORKSPACE_PAGE,
  HarnessPreferencesService,
} from '@decaf-ts/harness-core/ui/common';
import { WORKSPACE_FILES_CHAT } from '@decaf-ts/harness-files/ui';
import { TestAppComponent, TestHomeComponent } from '@harness/testing/app-outlet';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { leaveWorkspaceGuard } from '../../services/leave-workspace.guard';
import { DcfHarnessPanesService } from '../../services/panes.service';
import { WorkspaceService } from '../../services/workspace.service';
import { DcfHarnessWorkspacesPanesComponent } from './panes.component';

/** One turn asked of the false server; the test writes its answer. */
export interface PageRun {
  readonly sessionId: string;
  readonly text: string;
  aborted: boolean;
  push(text: string): void;
  end(): void;
}

/** Conversations of the false server: `a`, `b` and `c` in `w1`, `x` and `y` in `w2`. */
const SESSIONS = [['a', 'w1'], ['b', 'w1'], ['c', 'w1'], ['x', 'w2'], ['y', 'w2']].map(([sessionId, workspaceId]) => ({
  sessionId,
  workspaceId,
  title: `T-${sessionId}`,
  createdAt: 1,
  updatedAt: 1,
}));

/** What an element measures: nothing without a box of its own (`contents`) or on a page left behind. */
const widthOf = (element: Element, region: number): number =>
  element.classList.contains('contents') || element.closest('.ion-page-hidden') ? 0 : region;

/** The page under test; make one for each case and {@link WorkspacePage.close} it. */
export class WorkspacePage {
  readonly runs: PageRun[] = [];
  /** Approvals waiting, by conversation. */
  approvals: Record<string, any[]> = {};
  /** Holds the upload of every file until it is called. */
  upload: Promise<void> = Promise.resolve();
  /** The routes of the server; a case may replace one. */
  readonly api: any;
  notify!: (notice: { type: string; sessionId?: string; workspaceId?: string }) => void;
  /** The connection is back after a drop or a hidden tab. */
  reconnect!: () => void;
  router!: Router;
  page!: WorkspaceService;
  panes!: DcfHarnessPanesService;
  /** Width of the region of the conversations; what observes an element hears of a change in {@link settle}. */
  region = 1000;
  private readonly observers = new Set<{ tell(): void }>();
  private fixture?: ComponentFixture<TestAppComponent>;

  constructor() {
    localStorage.clear();
    sessionStorage.clear();
    const observers = this.observers;
    const measure = (element: Element): number => widthOf(element, this.region);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly told = new Map<Element, number | undefined>();
        constructor(private readonly callback: (entries: unknown[]) => void) {
          observers.add(this);
        }
        observe(element: Element): void {
          this.told.set(element, undefined);
        }
        unobserve(element: Element): void {
          this.told.delete(element);
        }
        disconnect(): void {
          this.told.clear();
          observers.delete(this);
        }
        /** Tells the width of each element observed, once for each value it has. */
        tell(): void {
          for (const [target, last] of [...this.told]) {
            const width = measure(target);
            if (width === last) continue;
            this.told.set(target, width);
            this.callback([{ target, contentRect: { width } }]);
          }
        }
      }
    );
    const none = async () => [];
    const known: any = {
      listWorkspaces: async () => [
        { workspaceId: 'w1', title: 'One', path: '/1' },
        { workspaceId: 'w2', title: 'Two', path: '/2' },
      ],
      listSessions: async () => SESSIONS.map((session) => ({ ...session })),
      getSession: async (id: string) => ({ ...SESSIONS.find((session) => session.sessionId === id)! }),
      history: vi.fn(none),
      branch: async () => ({ branch: null }),
      aiProviders: async () => [{ id: 'mock', label: 'Mock', models: ['m1'], defaultModel: 'm1', active: true }],
      providerDefault: async () => null,
      lastUsedModels: async () => ({ workspaces: {}, providers: {} }),
      sessionPermission: async () => ({ mode: 'edits', enforced: true }),
      sessionApprovals: vi.fn(async (id: string) => this.approvals[id] ?? []),
      terminalInteractions: none,
      pendingInteractions: none,
      isPluginEnabled: async () => false,
      filesSettings: async () => ({ enabled: false }),
    };
    // What a case does not name answers nothing.
    this.api = new Proxy(known, {
      set: (target, key: string, value) => ((target[key] = value), true),
      get: (target, key: string) => (key in target ? target[key] : key === 'then' ? undefined : (target[key] = vi.fn(async () => null))),
    });
    vi.spyOn(getNgxToast(), 'error').mockResolvedValue(undefined as never);
    vi.spyOn(getNgxToast(), 'success').mockResolvedValue(undefined as never);
  }

  /** Opens the application at an address. */
  async open(address: string): Promise<this> {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const world = this;
    class Transport {
      uploadAttachments = async (files: any[]) => {
        await world.upload;
        return files.map((file) => ({ ...file, attachmentId: `up-${file.name}`, file: undefined }));
      };
      reconnectToStream = async () => null;
      sendMessages = async (options: any) => world.answer(options);
    }
    class Commands {
      list = async () => [];
      execute = vi.fn();
      onCatalogChange = () => () => undefined;
      recordFeedback = vi.fn();
      downloadExport = vi.fn();
    }
    class Skills {
      catalog = async () => [];
      source = vi.fn();
    }
    TestBed.configureTestingModule({
      imports: [TestAppComponent, TranslateModule.forRoot()],
      providers: [
        provideIonicAngular(),
        { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
        provideRouter([
          {
            path: 'workspace/:workspaceId',
            component: DcfHarnessWorkspacesPanesComponent,
            canDeactivate: [leaveWorkspaceGuard],
            runGuardsAndResolvers: 'paramsChange',
          },
          { path: 'home', component: TestHomeComponent },
        ]),
        Transport,
        Commands,
        Skills,
        provideHarnessChat({
          transport: Transport as never,
          commands: Commands as never,
          skills: Skills as never,
          openSkill: () => undefined,
        }),
        { provide: HARNESS_WORKSPACE_API, useValue: this.api },
        { provide: HARNESS_PROVIDERS_API, useValue: this.api },
        {
          provide: HARNESS_WORKSPACE_NOTICES,
          useValue: {
            onNotice: (listener: any) => ((this.notify = listener), () => undefined),
            onConnected: (listener: any) => ((this.reconnect = listener), () => undefined),
          },
        },
        { provide: WORKSPACE_FILES_CHAT, useExisting: DcfHarnessComposerInsertService },
        { provide: HARNESS_WORKSPACE_PAGE, useExisting: WorkspaceService },
        {
          provide: HarnessPreferencesService,
          useValue: {
            loaded: Promise.resolve(),
            branding: signal({ heroHeadline: '', heroBadge: '' }),
            generalDefaults: GENERAL_VALUES,
            general: signal({ ...GENERAL_VALUES }),
            workspace: signal({ turnRailThreshold: 0 }),
          },
        },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (element: ElementRef<HTMLElement>, name: string, on: boolean) =>
              element.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    this.fixture = TestBed.createComponent(TestAppComponent);
    this.fixture.autoDetectChanges(true);
    document.body.appendChild(this.fixture.nativeElement);
    this.router = TestBed.inject(Router);
    this.page = TestBed.inject(WorkspaceService);
    this.panes = TestBed.inject(DcfHarnessPanesService);
    this.router.initialNavigation();
    await this.settle(4);
    await this.goTo(address);
    return this;
  }

  /** Goes to an address as a link does. */
  async goTo(address: string): Promise<boolean> {
    const moved = await this.router.navigateByUrl(address);
    await this.settle(16);
    return moved;
  }

  /** Ends the application. */
  close(): void {
    this.fixture?.destroy();
    this.fixture?.nativeElement.remove();
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  }

  /** Lets the page, the router and the timers of a click go on. */
  async settle(rounds = 10): Promise<void> {
    for (let round = 0; round < rounds; round += 1) {
      TestBed.tick();
      for (const observer of [...this.observers]) observer.tell();
      await new Promise((resolve) => setTimeout(resolve, 8));
    }
  }

  /** The address. */
  get url(): string {
    return this.router.url;
  }

  /** The page on screen: the router keeps the ones left behind in the document. */
  get root(): HTMLElement {
    return [...document.querySelectorAll<HTMLElement>('ngx-decaf-harness-workspaces-panes')].at(-1) ?? document.body;
  }

  /** An element of the page on screen, or `null`. */
  find<T extends HTMLElement = HTMLElement>(selector: string): T | null {
    return this.root.querySelector<T>(selector);
  }

  /** The chats on screen, from the first pane to the second. */
  get chats(): HTMLElement[] {
    return [...this.root.querySelectorAll<HTMLElement>('ngx-decaf-harness-workspaces-chat')];
  }

  /** The text area of a chat. */
  area(index: number): HTMLTextAreaElement {
    return this.chats[index]!.querySelector<HTMLTextAreaElement>('[data-testid="chat-composer-input"] textarea')!;
  }

  /** What is written in each chat on screen. */
  get written(): string[] {
    return this.chats.map((_, index) => this.area(index).value);
  }

  /** Whether each chat on screen shows this file in its composer. */
  attached(name: string): boolean[] {
    return this.chats.map(
      (chat) => !!chat.querySelector('ngx-decaf-harness-chat-attachment-preview')?.textContent?.includes(name)
    );
  }

  /** What is in the transcript of a pane, as `role:text`. */
  said(index: number): string[] {
    const { messages } = this.panes.injectorAt(index).get(HARNESS_CHAT_ENGINE).transcript()!;
    return messages.map(({ role, parts }) => `${role}:${parts.map((part) => (part.type === 'text' ? part.text : '')).join('')}`);
  }

  /** What was sent to one conversation. */
  runsOf(sessionId: string): PageRun[] {
    return this.runs.filter((run) => run.sessionId === sessionId);
  }

  /** Writes in a composer, in place of what is there. */
  async type(index: number, text: string): Promise<void> {
    const area = this.area(index);
    area.value = text;
    area.dispatchEvent(new Event('input', { bubbles: true }));
    await this.settle(4);
  }

  /** Writes in a composer and sends it. */
  async send(index: number, text: string): Promise<void> {
    await this.type(index, text);
    this.area(index).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await this.settle(8);
  }

  /** Pastes or drops one file on an element. */
  async file(kind: 'paste' | 'drop', name: string, target: EventTarget): Promise<void> {
    const event = new Event(kind, { bubbles: true, cancelable: true });
    Object.defineProperty(event, kind === 'paste' ? 'clipboardData' : 'dataTransfer', {
      value: { types: ['Files'], files: [new File(['c'], name, { type: 'text/plain' })], dropEffect: 'none' },
    });
    target.dispatchEvent(event);
    await this.settle(4);
  }

  /** Presses a control of the page. */
  async click(element: Element | null | undefined): Promise<void> {
    (element as HTMLElement).click();
    await this.settle(8);
  }

  private answer(options: any): ReadableStream {
    let controller!: ReadableStreamDefaultController<unknown>;
    let closed = false;
    let begun = false;
    const last = options.messages.at(-1);
    const id = this.runs.length + 1;
    const run: PageRun = {
      sessionId: options.body?.sessionId ?? last.metadata?.sessionId,
      text: last.parts.map((part: any) => part.text ?? '').join(''),
      aborted: false,
      push: (text) => {
        if (closed) return;
        if (!begun) {
          begun = true;
          controller.enqueue({ type: 'start', messageId: `m-${id}` });
          controller.enqueue({ type: 'text-start', id: 't' });
        }
        controller.enqueue({ type: 'text-delta', id: 't', delta: text });
      },
      end: () => {
        if (closed) return;
        closed = true;
        if (begun) controller.enqueue({ type: 'text-end', id: 't' });
        controller.enqueue({ type: 'finish' });
        controller.close();
      },
    };
    this.runs.push(run);
    // The server answers later, as a real one does.
    setTimeout(() => options.metadata?.sideChannel?.onUserMessageStored?.(last.id, `stored-${id}`), 40);
    return new ReadableStream({
      start: (created) => {
        controller = created;
        options.abortSignal?.addEventListener('abort', () => {
          run.aborted = true;
          if (closed) return;
          closed = true;
          controller.close();
        });
      },
    });
  }
}
