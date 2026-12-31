/**
 * @module harness-chat/ui/services/model-favorites
 * @description The one owner of the model favourites of this browser (`localStorage`).
 * @summary The chat, Prompt Studio and the Workspace page share the root instance, so starring a
 * model in one of them shows it as a favourite in all of them and keeps it across reloads.
 */
import { Injectable, signal } from '@angular/core';
import type { AgentChatModelFavorite } from '../../shared/types';

/** `localStorage` key holding the persisted model favourites. */
export const MODEL_FAVORITES_STORAGE_KEY = 'dcf-harness.chat.model-favorites';

/** The browser `localStorage`, or `null` when access is refused. */
function storageOrNull(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** Reads the stored model favourites; invalid payloads start empty. */
function loadFavorites(): AgentChatModelFavorite[] {
  const store = storageOrNull();
  if (!store) return [];
  try {
    const raw = store.getItem(MODEL_FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is AgentChatModelFavorite =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as AgentChatModelFavorite).provider === 'string' &&
          typeof (entry as AgentChatModelFavorite).model === 'string'
      )
      .map((entry) => ({ provider: entry.provider, model: entry.model }));
  } catch {
    return [];
  }
}

/** Persists the model favourites, ignoring storage failures. */
function saveFavorites(favorites: AgentChatModelFavorite[]): void {
  const store = storageOrNull();
  if (!store) return;
  try {
    store.setItem(MODEL_FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // Storage may be unavailable (private mode, quota); favourites remain in memory.
  }
}

/**
 * @description Root store of the model favourites of this browser
 * @summary One instance for the whole application: the favourites are read once from
 * `dcf-harness.chat.model-favorites` and every change is saved back to the same key.
 * @class DcfHarnessChatModelFavoritesService
 * @memberOf module:harness-chat/ui/services/model-favorites
 */
@Injectable({ providedIn: 'root' })
export class DcfHarnessChatModelFavoritesService {
  /** Model favourites persisted in `localStorage`. */
  readonly favorites = signal<AgentChatModelFavorite[]>(loadFavorites());

  /** Whether the model is a favourite of its provider. */
  isFavorite(entry: AgentChatModelFavorite): boolean {
    return this.favorites().some(
      (item) => item.provider === entry.provider && item.model === entry.model
    );
  }

  /** Adds or removes a model favourite and persists the list to `localStorage`. */
  toggle(entry: AgentChatModelFavorite): void {
    this.favorites.update((current) => {
      const exists = current.some(
        (item) => item.provider === entry.provider && item.model === entry.model
      );
      const next = exists
        ? current.filter((item) => !(item.provider === entry.provider && item.model === entry.model))
        : [...current, entry];
      saveFavorites(next);
      return next;
    });
  }
}
