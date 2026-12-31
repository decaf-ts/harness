/**
 * @module harness-board/ui/components/sources
 * @description The sources of the board in Settings, Board sources: the list of integrations and the five
 * cards of the open source.
 * @summary The `list` part draws the search and the sources by group; the `cards` part draws the connection,
 * the reading rules, the status mapping, the field mapping and the log of one source. The title, Test
 * connection, Save changes, the last sync line and the project selector are in the layout model. The
 * component reads the state of `DcfHarnessBoardSourcesService` and starts it on each visit.
 */
import { SlicePipe } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EnvironmentInjector,
  type OnInit,
  afterEveryRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import type { FormGroup } from "@angular/forms";
import { ActivatedRoute, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import {
  DcfAlertComponent,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCheckboxComponent,
  DcfCrudFieldComponent,
  DcfIconComponent,
  DcfInputFieldComponent,
  DcfRendererComponent,
  DcfSelectComponent,
  DcfTranslatePipe,
  Dynamic,
} from "@decaf-ts/for-angular";
import {
  DcfHarnessMenuComponent,
  DcfHarnessSettingsCardComponent,
  DcfHarnessSettingsEmptyComponent,
  DcfHarnessSettingsItemComponent,
  DcfHarnessSettingsRowsComponent,
  harnessSettingsRowButtonClass,
  harnessSettingsRowTheme,
} from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem } from "@decaf-ts/harness-core/ui";
import { HarnessInnerAriaDirective } from "@decaf-ts/harness-core/ui/common";
import type {
  BoardSourceLogRow,
  BoardSourceStatusAction,
  BoardSourceSettingsView,
} from "@decaf-ts/harness-core/ui/common";
import { ComponentEventNames } from "@decaf-ts/ui-decorators";
import { BoardFieldMapForm } from "../../../shared/models/BoardFieldMapForm.js";
import { BoardGithubConnectionForm } from "../../../shared/models/BoardGithubConnectionForm.js";
import { BoardGitlabConnectionForm } from "../../../shared/models/BoardGitlabConnectionForm.js";
import { BoardJiraConnectionForm } from "../../../shared/models/BoardJiraConnectionForm.js";
import { BoardLinearConnectionForm } from "../../../shared/models/BoardLinearConnectionForm.js";
import { BoardZendeskConnectionForm } from "../../../shared/models/BoardZendeskConnectionForm.js";
import {
  BoardGithubRulesForm,
  BoardLinearRulesForm,
  BoardSourceRulesForm,
  BoardZendeskRulesForm,
  setDirectionOptions,
} from "../../../shared/models/BoardSourceRulesForm.js";
import { HARNESS_BOARD_CONFIRM } from "../../helpers/confirm";
import { relativeTime } from "../../helpers/format";
import { BoardSourcesHandler } from "../../handlers/sources.handler";
import {
  DcfHarnessBoardSourcesService,
  type SourceFieldError,
} from "../../services/sources.service";
import { harnessBoardSourcesTheme, type IHarnessBoardSourcesTheme } from "./theme";

// The fields are drawn by name: the reference keeps the component in the build.
void DcfCrudFieldComponent;

/** Which of the three rendered forms changed. */
type SourceFormKind = "connection" | "rules" | "fields";

/** One open row menu of the status mapping and the button it hangs from. */
interface OpenStatusMenu {
  readonly index: number;
  readonly anchor: HTMLElement;
}

/** Event value of a control, bare or wrapped in `{ value }` or `{ detail }`. */
function valueOf(event: unknown): unknown {
  if (event && typeof event === "object") {
    if ("value" in event) return (event as { value?: unknown }).value;
    if ("detail" in event) return valueOf((event as { detail?: unknown }).detail);
  }
  return event;
}

function textOf(event: unknown): string {
  const value = valueOf(event);
  return value === null || value === undefined ? "" : String(value);
}

function checkedOf(event: unknown): boolean {
  return textOf(event) === "true" || valueOf(event) === true;
}

/**
 * @description Sources of the board (`ngx-decaf-harness-board-sources`)
 * @class DcfHarnessBoardSourcesComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-board-sources",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfAlertComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfCheckboxComponent,
    DcfHarnessMenuComponent,
    DcfHarnessSettingsCardComponent,
    DcfHarnessSettingsEmptyComponent,
    DcfHarnessSettingsItemComponent,
    DcfHarnessSettingsRowsComponent,
    DcfIconComponent,
    HarnessInnerAriaDirective,
    DcfInputFieldComponent,
    DcfRendererComponent,
    DcfSelectComponent,
    DcfTranslatePipe,
    SlicePipe,
  ],
  templateUrl: "./sources.component.html",
  styleUrl: "./sources.component.scss",
})
export class DcfHarnessBoardSourcesComponent implements OnInit {
  protected readonly state = inject(DcfHarnessBoardSourcesService);
  /** Unique id prefix of the controls. */
  readonly uid = input("dcf-harness-board-sources");
  /** Which part of the section this instance draws: the list of integrations or the cards of the open source. */
  readonly part = input<"list" | "cards">("cards");
  protected readonly theme: IHarnessBoardSourcesTheme = harnessBoardSourcesTheme;
  protected readonly rowTheme = harnessSettingsRowTheme;
  protected readonly rowButtonClass = harnessSettingsRowButtonClass;
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmSource = inject(HARNESS_BOARD_CONFIRM);
  private readonly connectionRenderer = viewChild<DcfRendererComponent>("connectionRenderer");
  private readonly rulesRenderer = viewChild<DcfRendererComponent>("rulesRenderer");
  private readonly fieldsRenderer = viewChild<DcfRendererComponent>("fieldsRenderer");
  /** The open menu of a status mapping row. */
  protected readonly openStatusMenu = signal<OpenStatusMenu | null>(null);
  /** Status mapping row the open menu acts on; kept when the menu closes before the select. */
  private readonly statusMenuRow = signal<number | null>(null);
  private readonly bound = new Map<SourceFormKind, { group: FormGroup; subscription: { unsubscribe(): void } }>();
  /** Language of the window: a change redraws the direction options translated. */
  private readonly language = toSignal(this.translate.onLangChange, { initialValue: null });
  /** Control carrying the server refusal of the last save, to clear it on the next one. */
  private errorControl: { setErrors(errors: Record<string, unknown> | null): void; errors: Record<string, unknown> | null } | null = null;
  /** Whether the last refused field is shown under a renderer control. */
  protected readonly fieldErrorApplied = signal(false);

  /** Options of the action select of a status mapping row. */
  protected readonly actionOptionList = computed(() =>
    this.state.actionOptions().map(({ value, text }) => ({ value, text }))
  );

  /** Globals given to the three forms drawn by `ngx-decaf-renderer`. */
  protected readonly formGlobals = {
    operation: "update",
    locale: "harness.board.sources",
    buttons: { clear: false },
    theme: { buttonsGrid: "hidden" },
  };

  /** Enter in a field saves, as the button does. */
  protected readonly handlers = {
    [ComponentEventNames.Submit]: (): Promise<void> => this.save(),
  };

  /** The connection form of the open source. */
  protected readonly connectionModel = computed(() => {
    const source = this.state.activeSource();
    const epoch = this.state.formEpoch();
    if (!source || epoch < 0) return null;
    const draft = untracked(() => this.state.draft());
    if (!draft) return null;
    if (source.sourceId === "jira") {
      return new BoardJiraConnectionForm({
        baseUrl: draft.connection.baseUrl,
        username: draft.connection.username,
        network: draft.connection.network,
      });
    }
    if (source.sourceId === "gitlab") {
      return new BoardGitlabConnectionForm({
        projectPath: draft.connection.projectPath,
        baseUrl: draft.connection.baseUrl,
        network: draft.connection.network,
      });
    }
    if (source.sourceId === "linear") {
      return new BoardLinearConnectionForm({
        teamKeys: draft.connection.teamKeys,
      });
    }
    if (source.sourceId === "zendesk") {
      return new BoardZendeskConnectionForm({
        baseUrl: draft.connection.baseUrl,
        username: draft.connection.username,
      });
    }
    return new BoardGithubConnectionForm({
      owner: draft.connection.owner,
      repo: draft.connection.repo,
      baseUrl: draft.connection.baseUrl,
      network: draft.connection.network,
    });
  });

  /** The reading rules form of the open source. */
  protected readonly rulesModel = computed(() => {
    this.language();
    const source = this.state.activeSource();
    const epoch = this.state.formEpoch();
    if (!source || epoch < 0) return null;
    const draft = untracked(() => this.state.draft());
    if (!draft) return null;
    const minutes = Number(draft.rules.everyMinutes);
    const translate = this.translate;
    untracked(() =>
      setDirectionOptions(
        ["both", "pull", "push"].map((value) => ({
          value,
          text: translate.instant(`harness.board.sources.${value}`),
        }))
      )
    );
    const base = {
      direction: draft.rules.direction,
      everyMinutes: Number.isFinite(minutes) ? minutes : 0,
      createTasks: draft.rules.createTasks,
    };
    if (source.sourceId === "jira") {
      return new BoardSourceRulesForm({
        ...base,
        projectKeys: draft.rules.projectKeys,
        jql: draft.rules.jql,
        writeStatus: draft.rules.writeStatus,
        writeEvidence: draft.rules.writeEvidence,
        writeChange: draft.rules.writeChange,
      });
    }
    if (source.sourceId === "linear") {
      return new BoardLinearRulesForm({
        ...base,
        writeStatus: draft.rules.writeStatus,
        writeEvidence: draft.rules.writeEvidence,
        writeChange: draft.rules.writeChange,
      });
    }
    if (source.sourceId === "zendesk") {
      return new BoardZendeskRulesForm({
        ...base,
        query: draft.rules.zendeskQuery,
        writeStatus: draft.rules.writeStatus,
        writeEvidence: draft.rules.writeEvidence,
        writeChange: draft.rules.writeChange,
      });
    }
    return new BoardGithubRulesForm({
      ...base,
      onlyLabels: draft.rules.onlyLabels,
      writeStatus: draft.rules.writeStatus,
      writeEvidence: draft.rules.writeEvidence,
      writeChange: draft.rules.writeChange,
    });
  });

  /** The field mapping form of the open source; only Jira has one. */
  protected readonly fieldsModel = computed(() => {
    const source = this.state.activeSource();
    const epoch = this.state.formEpoch();
    if (!source || source.sourceId !== "jira" || epoch < 0) return null;
    const draft = untracked(() => this.state.draft());
    if (!draft) return null;
    return new BoardFieldMapForm({ ...draft.fields });
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.part() === "cards" && BoardSourcesHandler.state === this.state) {
        this.state.leave();
        BoardSourcesHandler.state = undefined;
      }
      for (const entry of this.bound.values()) entry.subscription.unsubscribe();
      this.bound.clear();
    });
    afterEveryRender(() => {
      this.bindForm("connection", this.connectionRenderer());
      this.bindForm("rules", this.rulesRenderer());
      this.bindForm("fields", this.fieldsRenderer());
    });
    effect(() => {
      const failure = this.state.fieldError();
      untracked(() => this.applyFieldError(failure));
    });
  }

  ngOnInit(): void {
    if (this.part() !== "cards") return;
    BoardSourcesHandler.state = this.state;
    BoardSourcesHandler.flush();
    const params = this.route?.snapshot?.queryParamMap;
    void this.state.start(params?.get("projectId") ?? "", params?.get("source") ?? "");
  }

  /** Keeps the typed search over the list of integrations. */
  protected typeSearch(event: unknown): void {
    this.state.typeSearch(textOf(event));
  }

  /** Opens another source, asking first when the open one has changes not saved. */
  protected async pickSource(source: BoardSourceSettingsView): Promise<void> {
    const active = this.state.activeSource();
    if (active?.sourceId === source.sourceId) return;
    if (active && this.state.dirty()) {
      const confirmed = await this.confirmSource(this.translate, this.injector, {
        titleKey: "harness.board.sources.title",
        messageKey: "harness.board.sources.unsavedQuestion",
        params: { name: active.title },
        role: "confirm",
        buttonColor: "primary",
      });
      if (!confirmed) return;
    }
    this.state.setActiveSource(source.sourceId);
    this.keepAddress(source.sourceId);
  }

  /** Writes the source chosen in the address, beside the other parts of it. */
  private keepAddress(sourceId: string): void {
    if (!this.router) return;
    void this.router
      .navigate([], {
        relativeTo: this.route ?? undefined,
        queryParams: { source: sourceId },
        queryParamsHandling: "merge",
      })
      .catch(() => undefined);
  }

  /** Whether the source has a binding with a saved key. */
  protected connected(source: BoardSourceSettingsView): boolean {
    return this.state.connected(source);
  }

  /** Second line of a source in the list: its host or project, else not connected. */
  protected helperOf(source: BoardSourceSettingsView): string {
    return this.state.sourceHelper(source);
  }

  /** Whether the cards after the connection and the rules are drawn. */
  protected showsMapping(source: BoardSourceSettingsView): boolean {
    return source.on && this.connected(source);
  }

  /** Translation key of the state badge of a source. */
  protected stateKey(source: BoardSourceSettingsView): string {
    if (!source.on || !source.binding?.enabled) return "harness.board.sources.state.off";
    if (source.last && !source.last.ok) return "harness.board.sources.state.failed";
    return "harness.board.sources.state.on";
  }

  /** Badge colour of the state of a source. */
  protected stateColor(source: BoardSourceSettingsView): "success" | "light" | "error" {
    if (!source.on || !source.binding?.enabled) return "light";
    if (source.last && !source.last.ok) return "error";
    return "success";
  }

  /** Badge colour of a log outcome. */
  protected outcomeColor(row: BoardSourceLogRow): "success" | "primary" | "warning" | "error" {
    switch (row.outcome) {
      case "created":
      case "written":
        return "success";
      case "updated":
        return "primary";
      case "skipped":
      case "pending":
        return "warning";
      default:
        return "error";
    }
  }

  /** Relative time of a log row. */
  protected relative(at: number): string {
    return relativeTime(at, this.translate);
  }

  /** Rows of the menu of a status mapping line. */
  protected statusMenuItems(): IHarnessMenuItem[] {
    return [{ id: "remove", label: "harness.board.sources.remove", danger: true }];
  }

  /** Opens the menu of a status mapping line under its button, or closes it. */
  protected toggleStatusMenu(index: number, anchor: HTMLElement): void {
    if (this.openStatusMenu()?.index === index) {
      this.openStatusMenu.set(null);
      return;
    }
    this.statusMenuRow.set(index);
    this.openStatusMenu.set({ index, anchor });
  }

  /** Closes the menu of a status mapping line. */
  protected closeStatusMenu(): void {
    this.openStatusMenu.set(null);
  }

  /** Runs the chosen row of a status mapping menu. */
  protected selectStatusMenu(item: IHarnessMenuItem): void {
    const index = this.statusMenuRow();
    if (index === null) return;
    if (item.id === "remove") this.state.removeStatusRow(index);
  }

  /** The switch of the source: turns the plugin on while it is off, else edits `enabled`. */
  protected toggleSource(event: unknown): void {
    void this.state.toggleEnabled(checkedOf(event));
  }

  /** Adds the status typed to the mapping. */
  protected addStatus(): void {
    this.state.addStatus();
  }

  /** Changes the column of a mapping line. */
  protected pickColumn(index: number, event: unknown): void {
    this.state.changeStatusRow(index, { columnId: textOf(event) });
  }

  /** Changes the action of a mapping line. */
  protected pickAction(index: number, event: unknown): void {
    const action = textOf(event) as BoardSourceStatusAction;
    this.state.changeStatusRow(index, { action });
  }

  /** Keeps the name in the source typed for one board column of the write-back. */
  protected typeStatusBack(columnId: string, event: unknown): void {
    this.state.typeStatusBack(columnId, textOf(event));
  }

  /** Keeps the state of GitHub chosen for one board column of the write-back. */
  protected pickStatusBack(columnId: string, event: unknown): void {
    this.state.typeStatusBack(columnId, textOf(event));
  }

  /** Keeps the status typed for the next line of the mapping. */
  protected typeNewStatus(event: unknown): void {
    this.state.patchDraft({ newStatus: textOf(event) });
  }

  /** Puts a status offered by the source into the input of the mapping. */
  protected pickSuggestion(status: string): void {
    this.state.patchDraft({ newStatus: status });
  }

  /** Refusal shown under the field of a card that owns one. */
  protected fieldErrorAt(...fields: string[]): string {
    const failure = this.state.fieldError();
    return failure && fields.includes(failure.field) ? failure.message : "";
  }

  /** Refusal with no place under a renderer field, shown in the first card. */
  protected unplacedFieldError(): string {
    const failure = this.state.fieldError();
    if (!failure || this.fieldErrorApplied()) return "";
    if (failure.field === "key" || failure.field === "statusMap") return "";
    if (failure.field === "fieldMap" && !failure.control) return "";
    return failure.message;
  }

  /** Keeps the key typed for a replace. */
  protected typeKey(event: unknown): void {
    this.state.typeKey(textOf(event));
  }

  /** Saves the open source when something changed. */
  protected save(): Promise<void> {
    return this.state.dirty() ? this.state.save() : Promise.resolve();
  }

  /** Asks before forgetting the connection of the open source. */
  protected async forget(source: BoardSourceSettingsView): Promise<void> {
    const confirmed = await this.confirmSource(this.translate, this.injector, {
      titleKey: "harness.board.sources.forget",
      messageKey: "harness.board.sources.forgetQuestion",
      params: { name: source.title },
    });
    if (confirmed) await this.state.forget();
  }

  /** Failure shown in the first card when the read failed. */
  protected readError(): string {
    return this.state.loadError() || this.translate.instant("harness.board.sources.failed");
  }

  private applyFieldError(failure: SourceFieldError | null): void {
    if (this.errorControl) {
      const rest: Record<string, unknown> = { ...(this.errorControl.errors ?? {}) };
      delete rest["server"];
      this.errorControl.setErrors(Object.keys(rest).length ? rest : null);
      this.errorControl = null;
    }
    if (!failure?.control) {
      this.fieldErrorApplied.set(false);
      return;
    }
    for (const { group } of this.bound.values()) {
      const control = group.get(failure.control) as unknown as {
        setErrors(errors: Record<string, unknown> | null): void;
        markAsTouched(): void;
        errors: Record<string, unknown> | null;
      } | null;
      if (!control) continue;
      control.setErrors({ ...(control.errors ?? {}), server: failure.message });
      control.markAsTouched();
      this.errorControl = control;
      this.fieldErrorApplied.set(true);
      return;
    }
    this.fieldErrorApplied.set(false);
  }

  private bindForm(kind: SourceFormKind, renderer: DcfRendererComponent | undefined): void {
    const group = (renderer as unknown as { ownedSession?: { formGroup?: FormGroup } } | undefined)?.ownedSession
      ?.formGroup;
    if (!group) return;
    const current = this.bound.get(kind);
    if (current?.group === group) return;
    current?.subscription.unsubscribe();
    this.applyWriteDisabled(kind, group, textOf(group.get("direction")?.value));
    const subscription = group.valueChanges.subscribe(() => {
      this.syncDraft(kind, group.getRawValue() as Record<string, unknown>);
      if (kind === "rules") {
        this.applyWriteDisabled(kind, group, textOf(group.get("direction")?.value));
      }
    });
    this.bound.set(kind, { group, subscription });
  }

  /** Disables the write switches while the direction only reads, and the change while the comment is off. */
  private applyWriteDisabled(kind: SourceFormKind, group: FormGroup, direction: string): void {
    if (kind !== "rules") return;
    const onlyRead = direction === "pull";
    const setDisabled = (name: string, disabled: boolean): void => {
      const control = group.get(name) as unknown as
        | { disable(options?: { emitEvent?: boolean }): void; enable(options?: { emitEvent?: boolean }): void }
        | null;
      if (!control) return;
      if (disabled) control.disable({ emitEvent: false });
      else control.enable({ emitEvent: false });
    };
    setDisabled("writeStatus", onlyRead);
    setDisabled("writeEvidence", onlyRead);
    const evidenceOn = checkedOf(group.get("writeEvidence")?.value);
    setDisabled("writeChange", onlyRead || !evidenceOn);
  }

  private syncDraft(kind: SourceFormKind, values: Record<string, unknown>): void {
    const source = this.state.activeSource();
    const draft = this.state.draft();
    if (!source || !draft) return;
    if (kind === "connection") {
      const network = values["network"] !== undefined ? checkedOf(values["network"]) : draft.connection.network;
      if (source.sourceId === "jira") {
        this.state.patchDraft({
          connection: {
            ...draft.connection,
            baseUrl: textOf(values["baseUrl"]),
            username: textOf(values["username"]),
            network,
          },
        });
      } else if (source.sourceId === "gitlab") {
        this.state.patchDraft({
          connection: {
            ...draft.connection,
            projectPath: textOf(values["projectPath"]),
            baseUrl: textOf(values["baseUrl"]),
            network,
          },
        });
      } else if (source.sourceId === "linear") {
        this.state.patchDraft({
          connection: {
            ...draft.connection,
            teamKeys: textOf(values["teamKeys"]),
          },
        });
      } else if (source.sourceId === "zendesk") {
        this.state.patchDraft({
          connection: {
            ...draft.connection,
            baseUrl: textOf(values["baseUrl"]),
            username: textOf(values["username"]),
          },
        });
      } else {
        this.state.patchDraft({
          connection: {
            ...draft.connection,
            owner: textOf(values["owner"]),
            repo: textOf(values["repo"]),
            baseUrl: textOf(values["baseUrl"]),
            network,
          },
        });
      }
      return;
    }
    if (kind === "rules") {
      const direction = textOf(values["direction"]);
      this.state.patchDraft({
        rules: {
          ...draft.rules,
          ...(values["projectKeys"] !== undefined ? { projectKeys: textOf(values["projectKeys"]) } : {}),
          ...(values["jql"] !== undefined ? { jql: textOf(values["jql"]) } : {}),
          ...(values["query"] !== undefined ? { zendeskQuery: textOf(values["query"]) } : {}),
          ...(values["onlyLabels"] !== undefined ? { onlyLabels: textOf(values["onlyLabels"]) } : {}),
          direction: direction === "both" || direction === "push" ? direction : "pull",
          everyMinutes: textOf(values["everyMinutes"]),
          createTasks: checkedOf(values["createTasks"]),
          writeStatus: values["writeStatus"] !== undefined ? checkedOf(values["writeStatus"]) : draft.rules.writeStatus,
          writeEvidence: checkedOf(values["writeEvidence"]),
          writeChange: values["writeChange"] !== undefined ? checkedOf(values["writeChange"]) : draft.rules.writeChange,
        },
      });
      return;
    }
    this.state.patchDraft({
      fields: {
        title: textOf(values["title"]),
        description: textOf(values["description"]),
        priority: textOf(values["priority"]),
        labels: textOf(values["labels"]),
        sprint: textOf(values["sprint"]),
      },
    });
  }
}
