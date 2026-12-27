/**
 * @module harness-git/ui/components/pull-request/pull-request.component
 * @description The dialog that reads where the branch stands and creates its pull request.
 * @summary Attached to the document by {@link DcfHarnessGitPullRequestStore}, never drawn in the box of the
 * session info nor in the branch selector. A blocking code is said in words with the command to copy and
 * "Check again"; a ready state shows the repository, the base, the branch, the commits to push, the files
 * not committed, title, description and draft. Confirming sends exactly what was shown and typed; a refusal
 * keeps what was typed, and `changed` reads the state again and asks again.
 */
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfInputFieldComponent,
  DcfTextAreaComponent,
  Dynamic,
  copyToClipboard,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessModalComponent } from "@decaf-ts/harness-core/ui/common";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import {
  GIT_PR_DESCRIPTION_MAX,
  GIT_PR_TITLE_MAX,
  validateBranchName,
  type GitPullRequestCreateResult,
  type GitPullRequestRequest,
  type GitPullRequestView,
  type GitSuggestInfo,
} from "../../../shared/index";
import { pullRequestLink } from "../../helpers/pull-request-link";
import { DcfHarnessGitPullRequestStore } from "../../helpers/pull-request.service";
import { harnessGitPullRequestTheme } from "./theme";

/** How long after the last key typed into the base field the state is read. */
export const PULL_REQUEST_BASE_DEBOUNCE_MS = 400;

/**
 * @description Pull-request dialog (`ngx-decaf-harness-git-pull-request`)
 * @summary Opened by the store: it reads the state again on mount, shows a blocking code or the ready
 * form, and closes through the store so the focus goes back to the session info icon.
 * @class DcfHarnessGitPullRequestComponent
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-git-pull-request",
  standalone: true,
  imports: [
    TranslatePipe,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfInputFieldComponent,
    DcfTextAreaComponent,
    DcfHarnessModalComponent,
  ],
  templateUrl: "./pull-request.component.html",
  styleUrl: "./pull-request.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessGitPullRequestComponent {
  protected readonly store = inject(DcfHarnessGitPullRequestStore);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly theme = harnessGitPullRequestTheme;

  /** Whether the modal is open; the modal writes `false` when the person closes it. */
  protected readonly open = signal(true);
  /** The first read of the dialog is on its way. */
  protected readonly loading = signal(true);
  protected readonly base = signal("");
  protected readonly title = signal("");
  protected readonly description = signal("");
  protected readonly draft = signal(false);
  protected readonly titleTouched = signal(false);
  protected readonly readingBase = signal(false);
  protected readonly sending = signal(false);
  protected readonly suggesting = signal(false);
  protected readonly suggestInfo = signal<GitSuggestInfo | undefined>(undefined);
  protected readonly baseError = signal<string | null>(null);
  /** Base text typed and not read yet; the confirm button stays off while it is pending. */
  protected readonly pendingBase = signal<string | null>(null);
  protected readonly formError = signal<string | null>(null);
  protected readonly changed = signal(false);
  protected readonly refusal = signal<{ readonly code: string; readonly pushed: boolean } | null>(null);
  protected readonly created = signal<{
    readonly number: number;
    /** `null` when the address is not on the confirmed host. */
    readonly url: string | null;
    readonly created: boolean;
  } | null>(null);
  protected readonly copied = signal(false);

  private readonly uid = generateRandomValue();
  /** DOM ids of the fields and the errors tied to them. */
  protected readonly ids = {
    base: `git-pr-base-${this.uid}`,
    baseError: `git-pr-base-error-${this.uid}`,
    title: `git-pr-title-${this.uid}`,
    titleError: `git-pr-title-error-${this.uid}`,
    description: `git-pr-description-${this.uid}`,
    descriptionError: `git-pr-description-error-${this.uid}`,
    draft: `git-pr-draft-${this.uid}`,
  };

  /** Whether a ready state has been shown for this dialog; keeps the texts once the form is drawn. */
  private readonly formSeen = signal(false);
  private initialized = false;
  private destroyed = false;
  private generation = 0;
  private baseRead = 0;
  private baseTimer: ReturnType<typeof setTimeout> | undefined;
  private lastBaseRequest: string | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.generation++;
      this.clearBaseTimer();
    });
    effect(() => {
      const view = this.store.view();
      if (view && !view.blocked) this.formSeen.set(true);
    });
    effect(() => {
      const view = this.form();
      if (!view || this.initialized) return;
      this.initialized = true;
      this.title.set(view.title);
      this.description.set(view.description);
      this.base.set(view.base ?? "");
    });
    const workspaceId = this.store.workspaceId();
    if (workspaceId) {
      void this.store.suggestInfo(workspaceId).then((info) => {
        if (!this.destroyed) this.suggestInfo.set(info);
      });
    }
    void this.refresh();
  }

  /** The state seen now, when the form is drawn: ready, or blocked once the form was already open. */
  protected readonly form = computed<GitPullRequestView | null>(() => {
    const view = this.store.view();
    if (!view) return null;
    if (!view.blocked) return view;
    return this.formSeen() ? view : null;
  });

  /** Host and repository of the created pull request, when the re-read view still has them. */
  protected readonly createdOrigin = computed<string | null>(() => {
    const view = this.form();
    if (!view?.host) return null;
    const repository = view.baseRepository ?? view.repository;
    return repository ? `${view.host} / ${repository}` : view.host;
  });

  /** Whether the base typed differs from the base of the view shown: the confirm is off until read. */
  protected readonly staleBase = computed(() => {
    const view = this.form();
    if (!view) return false;
    const typed = this.base().trim();
    if (typed === "") return false;
    return typed !== (view.base ?? "");
  });

  /** Blocking code to say in words; once the form was open, any blocking code is said at the base field. */
  protected readonly blockedCode = computed<string | null>(() => {
    const view = this.store.view();
    if (!view?.blocked || this.form()) return null;
    return view.blocked;
  });

  /** Command to copy, made from the code and the host the server validated; `null` when the table has none. */
  protected readonly command = computed<string | null>(() => {
    const code = this.blockedCode();
    const view = this.store.view();
    if (!code || !view) return null;
    const host = view.host ?? "";
    const key = this.commandKey(code, host);
    return key ? this.translate.instant(key, { host }) : null;
  });

  /** Error at the base field, from the state read for it or from a refused read. */
  protected readonly baseErrorText = computed<string | null>(() => {
    const view = this.form();
    if (view?.blocked) return this.codeText(view.blocked);
    return this.baseError();
  });

  /** Inline error of the title field. */
  protected readonly titleError = computed<string | null>(() => {
    const value = this.title();
    if (value.length > GIT_PR_TITLE_MAX) return "harness.git.pullRequest.errors.titleLong";
    if (this.titleTouched() && value.trim() === "") return "harness.git.pullRequest.errors.titleRequired";
    return null;
  });

  /** Inline error of the description field. */
  protected readonly descriptionError = computed<string | null>(() =>
    this.description().length > GIT_PR_DESCRIPTION_MAX ? "harness.git.pullRequest.errors.descriptionLong" : null
  );

  /** Whether the confirm button is off. */
  protected readonly confirmDisabled = computed(() => {
    const view = this.form();
    if (
      !view ||
      view.blocked ||
      this.loading() ||
      this.readingBase() ||
      this.pendingBase() !== null ||
      this.staleBase() ||
      this.sending()
    ) {
      return true;
    }
    if (this.title().trim() === "") return true;
    return !!this.titleError() || !!this.descriptionError();
  });

  /** Key of the confirm button: what it does, with the number of commits when there are any. */
  protected readonly confirmKey = computed(() => {
    if (this.sending()) return "harness.git.pullRequest.confirm.sending";
    const push = this.form()?.push;
    if (!push) return "harness.git.pullRequest.confirm.create";
    if (push.total === 0) return "harness.git.pullRequest.confirm.pushBranch";
    if (push.total === 1) return "harness.git.pullRequest.confirm.pushOne";
    return "harness.git.pullRequest.confirm.pushCommits";
  });

  /** Parameters of the confirm button text. */
  protected readonly confirmParams = computed(() => ({ count: this.form()?.push?.total ?? 0 }));

  /** Whether Generate may ask the model now. */
  protected readonly canGenerate = computed(() => {
    const info = this.suggestInfo();
    const view = this.form();
    return (
      !!info?.enabled &&
      info.available !== false &&
      !this.suggesting() &&
      !this.sending() &&
      !this.readingBase() &&
      !!view?.from &&
      !!view?.head
    );
  });

  /** Text of the refusal of the last confirmation, with the pushed note when the commits already left. */
  protected readonly refusalText = computed<string | null>(() => {
    const fail = this.refusal();
    if (!fail) return null;
    const why = this.codeText(fail.code);
    return fail.pushed
      ? `${why} ${this.translate.instant("harness.git.pullRequest.result.pushed")}`
      : why;
  });

  /** Note saying the state changed and needs a new confirmation. */
  protected readonly changedText = computed<string | null>(() =>
    this.changed() ? this.codeText("changed") : null
  );

  /** Text of a code, with the general text for a code not in the catalogue. */
  protected codeText(code: string): string {
    const key = `harness.git.pullRequest.code.${code}`;
    const text = this.translate.instant(key);
    return text === key ? this.translate.instant("harness.git.pullRequest.unknown") : text;
  }

  /** Mode of the modal: written by the modal when it closes itself; the close itself goes through the store. */
  protected handleOpenChange(next: boolean): void {
    this.open.set(next);
  }

  /** Closes the dialog through the store, which returns the focus to the session info icon. */
  protected close(): void {
    this.store.close();
  }

  /** Reads the state again, for the blocked view and for "Check again". */
  protected async checkAgain(): Promise<void> {
    if (this.loading()) return;
    const workspaceId = this.store.workspaceId();
    if (!workspaceId) return;
    this.loading.set(true);
    this.baseError.set(null);
    this.copied.set(false);
    await this.store.read(workspaceId, this.base().trim() || undefined);
    if (this.destroyed) return;
    this.loading.set(false);
    this.focusAfterRender(
      '[data-testid="git-pr-base"] input',
      '[data-testid="git-pr-check-again"] button',
      '[data-testid="modal-dialog"]'
    );
  }

  /** Copies the command of the blocking code. */
  protected async copy(): Promise<void> {
    const command = this.command();
    if (!command) return;
    try {
      const clipboard = globalThis.navigator?.clipboard;
      if (clipboard?.writeText) await clipboard.writeText(command);
      else await copyToClipboard(command);
      if (!this.destroyed) this.copied.set(true);
    } catch {
      // The command stays on screen to be selected by hand.
    }
  }

  /**
   * Keeps the base typed and reads the state once the person stops typing; title and description stay.
   * @param {unknown} value - text of the base field.
   */
  protected handleBaseInput(value: unknown): void {
    const text = String(value ?? "");
    this.base.set(text);
    if (this.sending()) return;
    this.baseError.set(null);
    this.pendingBase.set(text);
    this.clearBaseTimer();
    this.baseTimer = setTimeout(() => this.flushBase(), PULL_REQUEST_BASE_DEBOUNCE_MS);
  }

  /** Reads the state for the base typed at once, when the field is left or its value committed. */
  protected flushBase(): void {
    this.clearBaseTimer();
    const text = this.pendingBase();
    if (text === null) return;
    this.pendingBase.set(null);
    const typed = text.trim();
    if (typed !== "" && validateBranchName(typed) !== null) {
      this.base.set(text);
      this.baseError.set(this.translate.instant("harness.git.pullRequest.errors.baseInvalid"));
      return;
    }
    const base = typed || undefined;
    if (base === this.lastBaseRequest) return;
    this.lastBaseRequest = base;
    this.formError.set(null);
    void this.loadBase(text);
  }

  private clearBaseTimer(): void {
    if (this.baseTimer !== undefined) clearTimeout(this.baseTimer);
    this.baseTimer = undefined;
  }

  /** Moves the focus to the first selector that exists once the next render is done. */
  private focusAfterRender(...selectors: string[]): void {
    afterNextRender(
      () => {
        for (const selector of selectors) {
          const target = this.host.nativeElement.querySelector<HTMLElement>(selector);
          if (!target) continue;
          target.focus();
          if (this.host.nativeElement.ownerDocument.activeElement === target) return;
        }
      },
      { injector: this.injector }
    );
  }

  /** Updates the title and marks it as touched, to show the required text. */
  protected handleTitle(value: unknown): void {
    this.titleTouched.set(true);
    this.title.set(String(value ?? ""));
  }

  /** Updates the description. */
  protected handleDescription(value: unknown): void {
    this.description.set(String(value ?? ""));
  }

  /** Updates the draft choice. */
  protected handleDraft(event: unknown): void {
    const source = event as { value?: unknown; detail?: { value?: unknown } } | null;
    const value = String(source?.value ?? source?.detail?.value ?? "");
    this.draft.set(value === "true");
  }

  /** Asks the model for the title and description and fills both fields. */
  protected async generate(): Promise<void> {
    const workspaceId = this.store.workspaceId();
    const view = this.form();
    if (!this.canGenerate() || !workspaceId || !view?.from || !view.head) return;
    const generation = this.generation;
    this.suggesting.set(true);
    this.formError.set(null);
    try {
      const suggestion = await this.store.suggest(workspaceId, {
        from: view.from,
        head: view.head,
        description: this.description(),
      });
      if (this.destroyed || generation !== this.generation) return;
      this.title.set(suggestion.title);
      this.description.set(suggestion.description);
      this.titleTouched.set(true);
    } catch {
      if (!this.destroyed && generation === this.generation) {
        this.formError.set(this.translate.instant("harness.git.pullRequest.errors.generateFailed"));
      }
    } finally {
      if (!this.destroyed && generation === this.generation) this.suggesting.set(false);
    }
  }

  /** Sends exactly the fields the person saw and typed; a second use while sending sends nothing. */
  protected async confirm(): Promise<void> {
    if (this.confirmDisabled()) return;
    const workspaceId = this.store.workspaceId();
    const view = this.form();
    if (!workspaceId || !view || view.blocked) return;
    if (!view.host || !view.remote || !view.repository || !view.baseRepository || !view.branch || !view.head) {
      return;
    }
    const base = this.base().trim() || view.base || "";
    const request: GitPullRequestRequest = {
      host: view.host,
      remote: view.remote,
      repository: view.repository,
      baseRepository: view.baseRepository,
      branch: view.branch,
      base,
      head: view.head,
      remoteHead: view.remoteHead ?? null,
      title: this.title(),
      description: this.description(),
      draft: this.draft(),
    };
    const generation = this.generation;
    this.sending.set(true);
    this.changed.set(false);
    this.refusal.set(null);
    this.formError.set(null);
    let result: GitPullRequestCreateResult;
    try {
      result = await this.store.create(workspaceId, request);
    } catch {
      if (this.destroyed || generation !== this.generation) return;
      this.sending.set(false);
      this.refusal.set({ code: "create-failed", pushed: false });
      return;
    }
    if (this.destroyed || generation !== this.generation) {
      if (result.ok) this.store.noticeCreated(result.number, result.created);
      return;
    }
    this.sending.set(false);
    if (result.ok) {
      this.created.set({
        number: result.number,
        url: pullRequestLink(result.url, view.host),
        created: result.created,
      });
      this.focusAfterRender(
        'a[data-testid="git-pr-result-link"]',
        '[data-testid="git-pr-close"] button',
        '[data-testid="modal-dialog"]'
      );
      void this.store.read(workspaceId, base || undefined);
      return;
    }
    if (result.code === "changed") {
      this.changed.set(true);
      await this.store.read(workspaceId, base || undefined);
      return;
    }
    this.refusal.set({ code: result.code, pushed: result.pushed });
    if (result.pushed) void this.store.read(workspaceId, base || undefined);
  }

  /** First read of the dialog: the state is read again when it opens. */
  private async refresh(): Promise<void> {
    const workspaceId = this.store.workspaceId();
    if (!workspaceId) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    await this.store.read(workspaceId);
    if (this.destroyed) return;
    this.loading.set(false);
  }

  /** Reads the state for the base typed; a refused read says the base is not valid at the field. */
  private async loadBase(text: string): Promise<void> {
    const workspaceId = this.store.workspaceId();
    if (!workspaceId) return;
    const reading = ++this.baseRead;
    this.baseError.set(null);
    this.readingBase.set(true);
    const result = await this.store.read(workspaceId, text.trim() || undefined);
    if (reading !== this.baseRead || this.destroyed) return;
    this.readingBase.set(false);
    if (result === null) {
      this.baseError.set(null);
      this.formError.set(this.translate.instant("harness.git.pullRequest.errors.readFailed"));
    } else {
      this.baseError.set(null);
      this.formError.set(null);
    }
  }

  /** Translation key of the command for a blocking code, when the table of the plan has one. */
  private commandKey(code: string, host: string): string | null {
    switch (code) {
      case "no-remote":
        return "harness.git.pullRequest.command.noRemote";
      case "remote-not-github":
      case "gh-signed-out":
        return host ? "harness.git.pullRequest.command.ghLogin" : null;
      case "repository-not-found":
        return "harness.git.pullRequest.command.ghStatus";
      case "behind":
        return "harness.git.pullRequest.command.gitPull";
      default:
        return null;
    }
  }
}
