import { ECHART_PRESET_NAMES } from '@decaf-ts/for-angular/charts';
import { describe, expect, it } from 'vitest';
import { ECHART_PRESETS } from './schema';

describe('ECHART_PRESETS', () => {
  it('holds the preset names of the library charts entry', () => {
    expect([...ECHART_PRESETS]).toEqual([...ECHART_PRESET_NAMES]);
  });
});
