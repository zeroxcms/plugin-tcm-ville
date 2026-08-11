import { describe, expect, it } from 'vitest';
import manifest from '../src/manifest.json';

describe('TCM Ville manifest', () => {
  it('keeps the plugin id, permission, owned type, and executable assets aligned', () => {
    expect(manifest.id).toBe('tcm-ville');
    expect(manifest.permissions.map((permission) => permission.value)).toEqual(['tcm-ville:play']);
    expect(Object.keys(manifest.contentTypes.blueprint)).toEqual(['tcm_player']);
    expect(manifest.assets.map((asset) => asset.path)).toEqual(['/assets/game.css', '/assets/game.js']);
  });
});
