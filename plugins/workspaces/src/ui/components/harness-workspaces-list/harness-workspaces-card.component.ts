/**
 * @module harness-workspaces/ui/components/harness-workspaces-list/harness-workspaces-card.component
 * @description One workspace card rendered inside the harness workspaces list.
 * @summary Consumes a {@link WorkspaceView} record through the generic `item`/`model` renderer
 * inputs and emits `startEvent` and `deleteEvent` so the hosting list owns the confirm dialog and
 * navigation. The bookmark toggle persists in `localStorage`.
 */
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfCardTitleComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from '@decaf-ts/for-angular';
import type { IDecafComponent } from '@decaf-ts/for-angular';
import type { WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import type { IHarnessWorkspacesListTheme } from './theme';
import { harnessWorkspacesListTheme } from './theme';

const FAVORITES_STORAGE_KEY = 'dcfh.workspace-favorites';

/**
 * @description Read the persisted pinned workspace ids.
 * @returns {Set<string>} pinned workspace ids stored in `localStorage`.
 */
export function readWorkspaceFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set<string>(
      Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
    );
  } catch {
    return new Set<string>();
  }
}

/**
 * @description Single workspace card (`ngx-decaf-harness-workspace-card`).
 * @summary Stateless view over one workspace descriptor with a persisted bookmark toggle.
 * @class HarnessWorkspaceCardComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: 'ngx-decaf-harness-workspace-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    DcfTranslatePipe,
    DcfCardComponent,
    DcfCardTitleComponent,
    DcfBadgeComponent,
    DcfIconComponent,
    DcfButtonComponent,
  ],
  templateUrl: './harness-workspaces-card.component.html',
  styleUrl: './harness-workspaces-card.component.scss',
})
export class HarnessWorkspaceCardComponent implements IDecafComponent {
  /** Theme slots shared with the list component. */
  readonly theme: IHarnessWorkspacesListTheme = harnessWorkspacesListTheme;

  /** Mapped item passed by the list renderer. */
  readonly item = input<WorkspaceView | undefined>(undefined);
  /** Raw workspace record passed by the list renderer. */
  readonly model = input<WorkspaceView | undefined>(undefined);

  /** Caller-provided classes. */
  readonly className = input('');
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-workspace-card-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model('');
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);

  /** Emitted when the card's start-session action is used. */
  readonly startEvent = output<{ workspaceId: string }>();
  /** Emitted when the card's delete action is used. */
  readonly deleteEvent = output<{ workspaceId: string }>();
  /** Emitted when the pin toggle changes state. */
  readonly pinEvent = output<{ workspaceId: string; pinned: boolean }>();

  /** Whether this workspace is marked as favorite. */
  readonly favorite = signal(false);

  /** The workspace descriptor rendered by this card. */
  readonly workspace = computed<WorkspaceView | null>(() => {
    const source = this.item() ?? this.model();
    return source && source.workspaceId ? source : null;
  });

  constructor() {
    effect(() => {
      const workspace = this.workspace();
      if (!workspace) return;
      untracked(() => this.favorite.set(this.readFavorite(workspace.workspaceId)));
    });
  }

  /**
   * @description Format a workspace timestamp as `YYYY-MM-DD HH:mm`.
   * @param {string} value - ISO timestamp or already formatted text.
   * @returns {string} the formatted timestamp.
   */
  formatUpdated(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    const pad = (part: number): string => `${part}`.padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  /**
   * @description Toggle the favorite flag and persist it.
   * @returns {void}
   */
  toggleFavorite(): void {
    const workspace = this.workspace();
    if (!workspace) return;
    const next = !this.favorite();
    this.favorite.set(next);
    this.writeFavorite(workspace.workspaceId, next);
    this.pinEvent.emit({ workspaceId: workspace.workspaceId, pinned: next });
  }

  /**
   * @description Emit the start-session action for this workspace.
   * @returns {void}
   */
  handleStart(): void {
    const workspace = this.workspace();
    if (workspace) this.startEvent.emit({ workspaceId: workspace.workspaceId });
  }

  /**
   * @description Emit the delete action for this workspace.
   * @returns {void}
   */
  handleDelete(): void {
    const workspace = this.workspace();
    if (workspace) this.deleteEvent.emit({ workspaceId: workspace.workspaceId });
  }

  private readFavorite(workspaceId: string): boolean {
    return readWorkspaceFavorites().has(workspaceId);
  }

  private writeFavorite(workspaceId: string, favorite: boolean): void {
    try {
      const ids = readWorkspaceFavorites();
      if (favorite) ids.add(workspaceId);
      else ids.delete(workspaceId);
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify([...ids]));
    } catch {
      // storage unavailable: keep the in-memory toggle
    }
  }
}
