import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentChatModelFavorite } from '../../shared/types';
import {
  DcfHarnessChatModelFavoritesService,
  MODEL_FAVORITES_STORAGE_KEY,
} from './model-favorites.service';

const chatFavorite: AgentChatModelFavorite = { provider: 'openai', model: 'gpt-5' };
const promptStudioFavorite: AgentChatModelFavorite = { provider: 'anthropic', model: 'claude-4' };

function build(): DcfHarnessChatModelFavoritesService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({});
  return TestBed.inject(DcfHarnessChatModelFavoritesService);
}

describe('DcfHarnessChatModelFavoritesService', () => {
  beforeEach(() => localStorage.removeItem(MODEL_FAVORITES_STORAGE_KEY));

  afterEach(() => TestBed.resetTestingModule());

  it('[C65] stores a starred model under the shared key and restores it after a reload', () => {
    const first = build();
    expect(first.favorites()).toEqual([]);
    first.toggle(chatFavorite);
    expect(first.favorites()).toEqual([chatFavorite]);
    expect(JSON.parse(localStorage.getItem(MODEL_FAVORITES_STORAGE_KEY) ?? 'null')).toEqual([
      chatFavorite,
    ]);
    const reloaded = build();
    expect(reloaded.favorites()).toEqual([chatFavorite]);
  });

  it('[C65] keeps one root instance so a model starred in the chat is a favourite in Prompt Studio too', () => {
    const chat = build();
    const promptStudio = TestBed.inject(DcfHarnessChatModelFavoritesService);
    expect(promptStudio).toBe(chat);

    chat.toggle(chatFavorite);
    expect(promptStudio.favorites()).toEqual([chatFavorite]);
    expect(promptStudio.isFavorite(chatFavorite)).toBe(true);

    promptStudio.toggle(promptStudioFavorite);
    expect(chat.favorites()).toEqual([chatFavorite, promptStudioFavorite]);
    expect(chat.isFavorite(promptStudioFavorite)).toBe(true);

    promptStudio.toggle(chatFavorite);
    expect(chat.favorites()).toEqual([promptStudioFavorite]);
    expect(JSON.parse(localStorage.getItem(MODEL_FAVORITES_STORAGE_KEY) ?? 'null')).toEqual([
      promptStudioFavorite,
    ]);
    const reloaded = build();
    expect(reloaded.favorites()).toEqual([promptStudioFavorite]);
  });

  it('[C65] ignores an invalid stored payload and keeps the valid entries', () => {
    localStorage.setItem(MODEL_FAVORITES_STORAGE_KEY, '{"broken":');
    expect(build().favorites()).toEqual([]);
    localStorage.setItem(
      MODEL_FAVORITES_STORAGE_KEY,
      JSON.stringify([{ provider: 'p' }, { provider: 'p', model: 'm' }, null])
    );
    expect(build().favorites()).toEqual([{ provider: 'p', model: 'm' }]);
  });
});
