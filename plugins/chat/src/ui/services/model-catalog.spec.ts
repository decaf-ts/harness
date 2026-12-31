import { describe, expect, it } from 'vitest';
import type { LlmProviderDescriptor } from '@decaf-ts/harness/shared';
import {
  DcfHarnessChatModelFavoritesService,
  modelsOf,
} from '@decaf-ts/harness-chat/ui/shell';

const descriptors: LlmProviderDescriptor[] = [
  { id: 'second', label: 'Second', models: ['m-second'] },
  {
    id: 'first',
    label: 'First',
    active: true,
    baseUrl: 'http://localhost:9999',
    models: ['m-one', 'm-two', 'm-one', ''],
    defaultModel: 'm-one',
    fastModels: ['m-two'],
    efforts: ['low', 'high'],
    description: 'first provider',
    modelCapabilities: {
      'm-one': { efforts: ['fast', 'slow'], vision: true, contextWindow: 200000 },
    },
  },
];

describe('modelsOf and the model favorites of the chat plugin', () => {
  it('[C66] modelsOf flattens the provider catalogue into selector models', () => {
    expect(modelsOf(descriptors)).toEqual([
      {
        id: 'm-one',
        name: 'm-one',
        provider: 'First',
        providerId: 'first',
        baseUrl: 'http://localhost:9999',
        supportsFast: false,
        isDefault: true,
        description: 'first provider',
        reasoning: {
          efforts: [
            { id: 'fast', name: 'Fast' },
            { id: 'slow', name: 'Slow' },
          ],
        },
        vision: true,
        contextWindow: 200000,
      },
      {
        id: 'm-two',
        name: 'm-two',
        provider: 'First',
        providerId: 'first',
        baseUrl: 'http://localhost:9999',
        supportsFast: true,
        description: 'first provider',
        reasoning: {
          efforts: [
            { id: 'low', name: 'Low' },
            { id: 'high', name: 'High' },
          ],
        },
      },
      {
        id: 'm-second',
        name: 'm-second',
        provider: 'Second',
        providerId: 'second',
        supportsFast: false,
      },
    ]);
  });

  it('[C66] modelsOf and the favorites service are exported by the chat plugin for every picker', () => {
    expect(typeof modelsOf).toBe('function');
    expect(DcfHarnessChatModelFavoritesService.prototype.toggle).toBeTypeOf('function');
    expect(DcfHarnessChatModelFavoritesService.prototype.isFavorite).toBeTypeOf('function');
  });
});
