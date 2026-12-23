/**
 * @module for-angular/agent/services/harness-skill-preview.service
 * @description Client service for the skill catalog lookup and the skill source preview.
 * @summary Reads the skill catalog through {@link AGENT_SKILL_TRANSPORT} once and shares the
 * request between callers; asks again only for a skill name it does not know, at most once per
 * name. Exposes which names are previewable (a known catalog skill with a listed path), opens the
 * preview through {@link AGENT_SKILL_PREVIEW_OPENER}, and reads one skill's bounded raw source for
 * the preview component. Without the transport or opener tokens every operation degrades to a
 * no-op / empty result so chips stay plain labels and nothing fails.
 */
import { Injectable, inject, signal } from '@angular/core';
import type { Signal } from '@angular/core';
import { HarnessError } from '@decaf-ts/harness/shared';
import type {
  SkillCatalogEntry,
  SkillSourceView,
  SkillTransport,
} from '@decaf-ts/harness/shared';
import {
  AGENT_SKILL_PREVIEW_OPENER,
  AGENT_SKILL_TRANSPORT,
} from '../tokens/agent-skill.tokens';
import type { SkillPreviewOpener } from '../tokens/agent-skill.tokens';

/**
 * @description Skill catalog lookup and source preview helper
 * @summary Shared service behind `ngx-decaf-harness-chat-reference-text` skill chips and
 * `ngx-decaf-harness-chat-skill-source-preview`. The catalog is read once through the optional
 * `AGENT_SKILL_TRANSPORT` token and shared across concurrent callers; an unknown name triggers at
 * most one extra catalog read per name. A chip is actionable only for a known skill with a path
 * and only when both tokens are provided.
 * @class DcfHarnessSkillPreviewService
 */
@Injectable({ providedIn: 'root' })
export class DcfHarnessSkillPreviewService {
  private readonly transport = inject<SkillTransport | null>(AGENT_SKILL_TRANSPORT, {
    optional: true,
  });
  private readonly opener = inject<SkillPreviewOpener | null>(AGENT_SKILL_PREVIEW_OPENER, {
    optional: true,
  });
  private readonly catalogState = signal<ReadonlyMap<string, SkillCatalogEntry>>(new Map());
  private catalogPromise: Promise<ReadonlyMap<string, SkillCatalogEntry>> | null = null;
  private readonly refreshed = new Set<string>();

  /**
   * @description Latest catalog loaded through the transport
   * @summary Empty map until the first read; read by chip templates to re-render when the catalog
   * arrives.
   * @type {Signal<ReadonlyMap<string, SkillCatalogEntry>>}
   */
  readonly catalog: Signal<ReadonlyMap<string, SkillCatalogEntry>> =
    this.catalogState.asReadonly();

  /** Whether both the skill transport and the preview opener tokens are provided. */
  get previewsEnabled(): boolean {
    return this.transport !== null && this.opener !== null;
  }

  /**
   * @description Whether a chip for one skill name can open the preview
   * @summary True only when both tokens are provided and the loaded catalog lists the exact
   * name with a non-empty source path.
   * @param {string} name - Skill name as spelled in the message token.
   * @return {boolean} `true` when the chip is an actionable button.
   */
  canPreview(name: string): boolean {
    if (!this.previewsEnabled) return false;
    const entry = this.catalogState().get(name);
    return typeof entry?.path === 'string' && entry.path.length > 0;
  }

  /**
   * @description Ensure the skill catalog has been read
   * @summary Reads the catalog once and shares the in-flight request between callers. For an
   * unknown `name`, asks for the catalog once more, at most once per name, so a skill added after
   * the first read can still resolve; a known name never triggers another request. Failures leave
   * the catalog as it was and never reject.
   * @param {string} [name] - Skill name the caller is looking up.
   * @return {Promise<void>} Resolves once the catalog read settled.
   */
  ensureCatalog(name?: string): Promise<void> {
    return this.loadCatalog().then((catalog) => {
      if (!name || !this.transport || catalog.has(name) || this.refreshed.has(name)) return;
      this.refreshed.add(name);
      this.catalogPromise = null;
      return this.loadCatalog().then(() => undefined);
    });
  }

  /**
   * @description Ask the shell to open the source preview of one skill
   * @summary No-op when the opener or the transport token is absent.
   * @param {string} name - Skill name to preview.
   * @return {void}
   */
  open(name: string): void {
    if (!this.previewsEnabled) return;
    this.opener?.(name);
  }

  /**
   * @description Read one skill's bounded raw source through the transport
   * @param {string} name - Skill name to read.
   * @return {Promise<SkillSourceView>} The bounded raw source view.
   * @throws {HarnessError} `SkillTransportUnavailableError` (503) when the transport token is not
   * provided.
   */
  async source(name: string): Promise<SkillSourceView> {
    if (!this.transport) {
      throw new HarnessError(
        'The skill transport is not available',
        'SkillTransportUnavailableError',
        503
      );
    }
    return this.transport.source(name);
  }

  private loadCatalog(): Promise<ReadonlyMap<string, SkillCatalogEntry>> {
    if (!this.transport) return Promise.resolve(new Map());
    if (!this.catalogPromise) {
      const transport = this.transport;
      this.catalogPromise = Promise.resolve()
        .then(() => transport.catalog())
        .then((entries) => {
          const map = new Map(entries.map((entry) => [entry.name, entry]));
          this.catalogState.set(map);
          return map;
        })
        .catch(() => {
          this.catalogPromise = null;
          return this.catalogState();
        });
    }
    return this.catalogPromise;
  }
}
