/**
 * The relay of an action: what the answer of the server publishes.
 */
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { GenuiActionEvents } from '@decaf-ts/harness-core/ui/common';
import { DEFAULT_GENUI_CONFIG, GENUI_CONFIG } from '../helpers/genui.config';
import { GenuiActionService } from './genui-action.service';

const EVENT = { sessionId: 'session-7', name: 'go', blockId: 'block-1', specId: 'spec-1', payload: {} };

describe('GenuiActionService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GENUI_CONFIG, useValue: { ...DEFAULT_GENUI_CONFIG, autoRelay: true } },
      ],
    });
  });

  async function relay(answer: Record<string, unknown>): Promise<GenuiActionEvents> {
    const sent = TestBed.inject(GenuiActionService).relay(EVENT);
    TestBed.inject(HttpTestingController).expectOne(DEFAULT_GENUI_CONFIG.actionUrl).flush(answer);
    await sent;
    return TestBed.inject(GenuiActionEvents);
  }

  it('GU7: an action answered with accepted: true notifies the session of that action', async () => {
    const events = await relay({ accepted: true });

    expect(events.accepted()).toMatchObject({ sessionId: 'session-7', name: 'go', blockId: 'block-1', specId: 'spec-1' });
  });

  it('GU7: an action that is not accepted notifies nobody', async () => {
    expect((await relay({ accepted: false })).accepted()).toBeNull();
  });
});
