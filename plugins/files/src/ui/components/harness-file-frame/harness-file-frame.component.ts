/**
 * @module harness-files/ui/components/harness-file-frame/harness-file-frame.component
 * @description Word, PowerPoint, spreadsheet and rich PDF viewers in a sandboxed frame.
 * @summary The frame carries `sandbox="allow-scripts"` alone, so a document cannot
 * read the token, the storage or the page. The component hands it the installed
 * extra code and the document bytes by message once the frame is ready, accepts
 * messages of that frame only, and shows the reason and a download control when
 * the render fails or answers nothing within 30 s. The frame is created only when
 * code and bytes are there, one for each document: it gets the code once, and a
 * second load or `ready` of it is a failure. A link of a document only shows its
 * address, with a control that opens `http` and `https` ones. For PDF it draws the zoom
 * (25% to 400%), fit-to-width and browser-viewer controls.
 * @class DcfHarnessFileFrameComponent
 * @category Harness Files
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import {
  DOCUMENT_FRAME_SANDBOX,
  DOCUMENT_FRAME_TIMEOUT_MS,
  SHEETS_MAX_CELLS,
  documentFrameHtml,
  documentFrameNonce,
  frameMessageOf,
} from "../../helpers/document-frame";
import type {
  DocumentCodeFile,
  DocumentInitMessage,
  DocumentViewer,
  DocumentZoomMessage,
} from "../../helpers/document-frame";
import { dcfHarnessFileFrameTheme } from "./theme";
import type { IDcfHarnessFileFrameTheme } from "./theme";

/** Smallest PDF zoom. */
export const PDF_MIN_ZOOM = 25;
/** Largest PDF zoom. */
export const PDF_MAX_ZOOM = 400;

/** The frame on screen and what it was already given. */
interface FrameSession {
  readonly frame: HTMLIFrameElement;
  readonly nonce: string;
  readonly document: Omit<DocumentInitMessage, "type" | "labels" | "zoom" | "fit">;
  sent: boolean;
  loads: number;
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-file-frame",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DcfButtonComponent, DcfTranslatePipe],
  templateUrl: "./harness-file-frame.component.html",
  styleUrl: "./harness-file-frame.component.scss",
})
export class DcfHarnessFileFrameComponent implements IDecafComponent {
  /** Tailwind class slots of the component. */
  readonly theme: IDcfHarnessFileFrameTheme = dcfHarnessFileFrameTheme;
  private readonly media = inject(NgxMediaService);
  private readonly translate = inject(TranslateService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly host = viewChild<ElementRef<HTMLElement>>("host");

  /** Caller-provided classes joined to the root slot. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-file-frame-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the media service's dark palette. */
  readonly enableDarkMode = input(true);

  /** Viewer that renders the document. */
  readonly viewer = input.required<DocumentViewer>();
  /** Code files of the installed extra, as text. */
  readonly files = input<readonly DocumentCodeFile[]>([]);
  /** Bytes of the document; `null` until they are read. */
  readonly data = input<ArrayBuffer | null>(null);
  /** Name of the file, used for CSV and TSV parsing. */
  readonly filename = input("");
  /** The user asked to download the document. */
  readonly downloadEvent = output<void>();
  /** The user asked for the viewer of the browser instead of the rich PDF viewer. */
  readonly browserViewerEvent = output<void>();

  /** Code, bytes and name of the document, once code and bytes are there. */
  private readonly source = computed(() => {
    const files = this.files();
    const data = this.data();
    return files.length && data
      ? { viewer: this.viewer(), files, data, filename: this.filename() }
      : null;
  });
  /** Render state of the frame; a new document starts again. */
  protected readonly state = linkedSignal<unknown, "loading" | "ready" | "failed">({
    source: this.source,
    computation: () => "loading",
  });
  /** Why the document failed, when it did. */
  protected readonly failure = linkedSignal<unknown, string>({
    source: this.source,
    computation: () => "",
  });
  /** Address of the link the user activated in the document, or empty. */
  protected readonly link = linkedSignal<unknown, string>({
    source: this.source,
    computation: () => "",
  });
  /** Whether the address of the link may be opened: `http` and `https` only. */
  protected readonly openable = computed(() => /^https?:\/\//i.test(this.link()));
  /** Current PDF zoom. */
  protected readonly zoom = signal(100);
  /** Whether the PDF is fitted to the width. */
  protected readonly fit = signal(false);
  protected readonly minZoom = PDF_MIN_ZOOM;
  protected readonly maxZoom = PDF_MAX_ZOOM;

  private session: FrameSession | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly onMessage = (event: MessageEvent): void => {
    const session = this.session;
    const message = frameMessageOf(event, session?.frame.contentWindow);
    if (!session || !message) return;
    if (message.type === "dcf-document:ready") {
      // Once, from the page we wrote: anything else means the frame went elsewhere.
      if (session.sent || message.nonce !== session.nonce) this.fail(this.navigated());
      else this.sendInit(session);
      return;
    }
    if (message.nonce !== session.nonce) return;
    if (message.type === "dcf-document:done") {
      this.clearTimer();
      this.state.set("ready");
    } else if (message.type === "dcf-document:error") {
      this.fail(message.message || "failed");
    } else if (message.type === "dcf-document:link") {
      this.link.set(String(message.href ?? ""));
    }
  };

  constructor() {
    window.addEventListener("message", this.onMessage);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener("message", this.onMessage);
      this.stop();
    });
    effect(() => {
      const dark = this.enableDarkMode() && this.media.isDarkModeSignal();
      untracked(() =>
        this.media.toggleClass(this.element, AngularEngineKeys.DARK_PALETTE_CLASS, dark)
      );
    });
    // One new frame for each document.
    effect((onCleanup) => {
      const host = this.host()?.nativeElement;
      const source = this.source();
      if (!host || !source) return;
      untracked(() => this.start(host, source));
      onCleanup(() => this.stop());
    });
  }

  /** Root class joining the theme root and the caller classes. */
  readonly elementClass = computed(() =>
    `${this.theme.root} ${this.className()}`.trim()
  );

  /** Creates the frame of one document and starts its 30 s limit. */
  private start(host: HTMLElement, source: FrameSession["document"]): void {
    this.stop();
    const frame = host.ownerDocument.createElement("iframe");
    const session: FrameSession = {
      frame,
      nonce: documentFrameNonce(),
      document: source,
      sent: false,
      loads: 0,
    };
    frame.setAttribute("sandbox", DOCUMENT_FRAME_SANDBOX);
    frame.setAttribute("referrerpolicy", "no-referrer");
    frame.setAttribute("title", source.filename || source.viewer);
    frame.setAttribute("data-testid", "workspace-files-document-frame");
    frame.className = this.theme.frame;
    // Its own page loads once; a second load is another page.
    frame.addEventListener("load", () => {
      if (this.session === session && ++session.loads > 1) this.fail(this.navigated());
    });
    // Set before the frame enters the page, so that no empty page loads first.
    frame.srcdoc = documentFrameHtml(session.nonce);
    this.session = session;
    host.appendChild(frame);
    this.timer = setTimeout(
      () => this.fail(this.translate.instant("harness.files.document.timeout")),
      DOCUMENT_FRAME_TIMEOUT_MS
    );
  }

  /** Removes the frame and its limit. */
  private stop(): void {
    this.clearTimer();
    const session = this.session;
    this.session = null;
    session?.frame.remove();
  }

  /** Sends the code and the bytes to the frame. */
  private sendInit(session: FrameSession): void {
    session.sent = true;
    const message: DocumentInitMessage = {
      type: "dcf-document:init",
      ...session.document,
      labels: {
        cellsTruncated: this.translate.instant("harness.files.document.cellsTruncated", {
          max: SHEETS_MAX_CELLS,
        }),
        htmlLeftOut: this.translate.instant("harness.files.document.htmlLeftOut"),
        pageFailed: this.translate.instant("harness.files.document.pageFailed"),
      },
      zoom: this.zoom(),
      fit: this.fit(),
    };
    // The origin of a sandboxed frame has no name to send to.
    this.post(message);
  }

  private post(message: DocumentInitMessage | DocumentZoomMessage): void {
    this.session?.frame.contentWindow?.postMessage(message, "*");
  }

  private navigated(): string {
    return this.translate.instant("harness.files.document.navigated");
  }

  private fail(reason: string): void {
    this.stop();
    this.failure.set(reason);
    this.state.set("failed");
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Opens the address shown, on the user's click. */
  protected handleOpenLink(): void {
    if (this.openable()) window.open(this.link(), "_blank", "noopener,noreferrer");
    this.link.set("");
  }

  /** Changes the PDF zoom by a step, inside 25% to 400%. */
  protected handleZoom(delta: number): void {
    const next = Math.max(PDF_MIN_ZOOM, Math.min(PDF_MAX_ZOOM, this.zoom() + delta));
    if (next === this.zoom()) return;
    this.zoom.set(next);
    this.fit.set(false);
    this.sendZoom(next);
  }

  /** Fits the PDF to the width of the frame. */
  protected handleFit(): void {
    this.fit.set(true);
    this.post({ type: "dcf-document:fit" });
  }

  private sendZoom(zoom: number): void {
    this.post({ type: "dcf-document:zoom", zoom });
  }
}
