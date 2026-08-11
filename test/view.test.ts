import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('TCM Ville client view', () => {
  it('references only the two manifest-approved executable assets', async () => {
    const view = await readFile(resolve('public/sections/game.liquid'), 'utf8');
    expect(view).toContain('/admin/plugins/tcm-ville/assets/game.css');
    expect(view).toContain('/admin/plugins/tcm-ville/assets/game.js');
    expect(view).toContain('data-tcm-ville-ui');
    expect(view).not.toMatch(/<script(?![^>]+src=)/);
  });

  it('builds a bundled client and utilities-only stylesheet', async () => {
    const [script, stylesheet] = await Promise.all([
      readFile(resolve('public/assets/game.js'), 'utf8'),
      readFile(resolve('public/assets/game.css'), 'utf8'),
    ]);
    expect(script.length).toBeGreaterThan(100_000);
    expect(script).toContain('/admin/plugins/tcm-ville/api');
    expect(script).toContain('[data-tcm-ville-ui]');
    expect(stylesheet).toContain('.fixed');
    expect(stylesheet).toContain('touch-action:manipulation');
    expect(stylesheet).not.toContain('box-sizing:border-box;margin:0;padding:0');
  });
});
