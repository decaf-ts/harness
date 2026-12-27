/**
 * @module harness-git/ui/helpers/pull-request.service
 * @description Pull-request state and dialog of the git screens in the session info box.
 * @summary Holds the view read for the workspace the box shows, reads it again on demand and attaches the
 * pull-request dialog to the document, outside the box. One dialog at a time, also while its code loads.
 * A change of the active workspace or conversation closes it and drops late answers; turning the plugin off
 * destroys it. The store imports no host service and loads the dialog only when it opens.
 */
import {
  ApplicationRef,
  type ComponentRef,
  DOCUMENT,
  DestroyRef,
  EnvironmentInjector,
  Injectable,
  createComponent,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import { getNgxToast } from "@decaf-ts/for-angular";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, HARNESS_WORKSPACE_PAGE } from "@decaf-ts/harness-core/ui/common";
import { TranslateService } from "@ngx-translate/core";
import type {
  GitPullRequestCreateResult,
  GitPullRequestRequest,
  GitPullRequestSuggestRequest,
  GitPullRequestSuggestion,
  GitPullRequestView,
  GitSuggestInfo,
} from "../../shared/index";
import { GitClient } from "../transport/git.client";
import { GIT_TRANSPORT, type IGitTransport } from "../transport/git.transport";

/**
 * @description Pull-request state of the session info box and the one dialog it opens
 * @summary Read while the box follows a workspace; an error or a `403` leaves no view, so no button is
 * drawn. The dialog is created with the injector of the plugin, attached to the application and placed in
 * `document.body`; on closing, and when the plugin is turned off, it is destroyed. Before opening, the
 * control that has as `aria-controls` the id of the `role="dialog"` around the button is kept and gets the
 * focus back when the dialog closes.
 * @class DcfHarnessGitPullRequestStore
 */
@Injectable()
export class DcfHarnessGitPullRequestStore {
  private readonly transport: IGitTransport =
    inject(GIT_TRANSPORT, { optional: true }) ??
    new GitClient(inject(HARNESS_UI_API_BASE), {
      token: inject(HARNESS_UI_API_TOKEN, { optional: true })?.(),
    });
  private readonly page = inject(HARNESS_WORKSPACE_PAGE, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly doc = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);

  /** Workspace the view belongs to; `null` until the box shows one. */
  readonly workspaceId = signal<string | null>(null);
  /** Last view read for that workspace; `null` while hidden, loading or refused. */
  readonly view = signal<GitPullRequestView | null>(null);

  private reading = 0;
  private openToken = 0;
  private opening = false;
  private dialog: ComponentRef<unknown> | null = null;
  private returnFocus: HTMLElement | null = null;

  constructor() {
    const page = this.page;
    if (page) {
      let workspace = untracked(() => page.activeWorkspaceId() ?? null);
      let session = untracked(() => page.activeSessionId() ?? null);
      effect(
        () => {
          const nextWorkspace = page.activeWorkspaceId() ?? null;
          const nextSession = page.activeSessionId() ?? null;
          if (nextWorkspace === workspace && nextSession === session) return;
          workspace = nextWorkspace;
          session = nextSession;
          untracked(() => {
            this.close();
            this.view.set(null);
          });
        },
        { injector: this.injector }
      );
    }
    this.destroyRef.onDestroy(() => this.close());
  }

  /**
   * Tells the store which workspace the box now follows. A new workspace closes the dialog and forgets
   * the view; the same workspace after the box was closed forgets it too, so the next read is the only
   * source of what the button shows.
   * @param {string} workspaceId - workspace the Changes group is drawn for.
   */
  enter(workspaceId: string): void {
    if (this.workspaceId() !== workspaceId) {
      this.close();
      this.workspaceId.set(workspaceId);
      this.reading++;
      this.view.set(null);
      return;
    }
    if (!this.dialog && !this.opening) {
      this.reading++;
      this.view.set(null);
    }
  }

  /**
   * Reads where the branch stands. A late answer, or one for a workspace no longer followed, changes
   * nothing. A refusal leaves the last view as it was; a first refusal leaves no view, so no button.
   * @param {string} workspaceId - registered workspace id.
   * @param {string} [base] - base branch typed by the person; absent uses the default branch.
   * @returns {Promise<GitPullRequestView | null>} the view, or `null` when refused.
   */
  async read(workspaceId: string, base?: string): Promise<GitPullRequestView | null> {
    const reading = ++this.reading;
    try {
      const view = await this.transport.pullRequest(workspaceId, base);
      if (reading !== this.reading || workspaceId !== this.workspaceId()) return null;
      this.view.set(view);
      return view;
    } catch {
      return null;
    }
  }

  /**
   * Reads whether the model may propose the pull-request texts.
   * @param {string} workspaceId - registered workspace id.
   * @returns {Promise<GitSuggestInfo | undefined>} the switch and availability, or `undefined` when refused.
   */
  async suggestInfo(workspaceId: string): Promise<GitSuggestInfo | undefined> {
    try {
      return await this.transport.suggestInfo(workspaceId);
    } catch {
      return undefined;
    }
  }

  /**
   * Asks the model for the title and description of the pull request.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestSuggestRequest} request - base head, branch head and present description.
   * @returns {Promise<GitPullRequestSuggestion>} the split texts and the model used.
   */
  suggest(
    workspaceId: string,
    request: GitPullRequestSuggestRequest
  ): Promise<GitPullRequestSuggestion> {
    return this.transport.suggestPullRequest(workspaceId, request);
  }

  /**
   * Sends the confirmed fields to push and create the pull request.
   * @param {string} workspaceId - registered workspace id.
   * @param {GitPullRequestRequest} request - the confirmed fields, title, description and draft.
   * @returns {Promise<GitPullRequestCreateResult>} the created pull request or a refusal code.
   */
  create(
    workspaceId: string,
    request: GitPullRequestRequest
  ): Promise<GitPullRequestCreateResult> {
    return this.transport.createPullRequest(workspaceId, request);
  }

  /**
   * Tells by a notice that a pull request was created (or already existed) after the dialog was gone
   * (another workspace or conversation came on screen while the creation was on its way).
   * @param {number} number - number of the pull request.
   * @param {boolean} [created] - `false` when it already existed before this confirmation.
   */
  noticeCreated(number: number, created = true): void {
    const key = created ? "harness.git.pullRequest.notice.created" : "harness.git.pullRequest.notice.existing";
    const text = this.translate?.instant(key, { number });
    const fallback = created ? `Pull request #${number} created.` : `Pull request #${number} already exists.`;
    void getNgxToast().success(text && text !== key ? text : fallback);
  }

  /**
   * Opens the pull-request dialog outside the box. One dialog at a time, also while its code loads; a
   * second call does nothing. Before opening, keeps the control whose `aria-controls` names the box the
   * button is in, so it can get the focus back when the dialog closes.
   * @param {Element | null} [from] - the control that was used, inside the box.
   * @returns {Promise<void>} resolves once the dialog is attached or the opening was abandoned.
   */
  async open(from?: Element | null): Promise<void> {
    if (this.dialog || this.opening || !this.workspaceId()) return;
    this.returnFocus = this.boxControl(from ?? null);
    this.opening = true;
    const token = ++this.openToken;
    try {
      const { DcfHarnessGitPullRequestComponent } = await import(
        "../components/pull-request/pull-request.component"
      );
      if (token !== this.openToken || !this.opening) return;
      this.opening = false;
      const ref = createComponent(DcfHarnessGitPullRequestComponent, {
        environmentInjector: this.injector,
      });
      this.dialog = ref;
      ref.onDestroy(() => {
        if (this.dialog === ref) this.dialog = null;
      });
      this.appRef.attachView(ref.hostView);
      this.doc.body.appendChild(ref.location.nativeElement);
    } catch {
      if (token === this.openToken) {
        this.opening = false;
        this.returnFocus = null;
      }
    }
  }

  /**
   * Closes and destroys the dialog, drops late answers of the reads it started and gives the focus back to
   * the control of the box, when it still exists. Safe to call when no dialog is open.
   */
  close(): void {
    const dialog = this.dialog;
    const focus = this.returnFocus;
    this.dialog = null;
    this.returnFocus = null;
    this.opening = false;
    this.openToken++;
    this.reading++;
    if (dialog) {
      this.appRef.detachView(dialog.hostView);
      dialog.destroy();
      (dialog.location.nativeElement as HTMLElement).remove();
    }
    if (focus?.isConnected) focus.focus();
  }

  /** The control whose `aria-controls` names the `role="dialog"` around the control used to open. */
  private boxControl(from: Element | null): HTMLElement | null {
    const box = from?.closest?.('[role="dialog"]') as HTMLElement | null;
    const id = box?.id;
    if (!id) return null;
    const doc = from?.ownerDocument ?? this.doc;
    return (
      Array.from(doc.querySelectorAll<HTMLElement>("[aria-controls]")).find(
        (element) => element.getAttribute("aria-controls") === id
      ) ?? null
    );
  }
}
