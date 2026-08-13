import { describe, expect, it } from 'vitest';
import { farmerSkillIntervalSec } from './rules.js';

describe('farmer automation speed', () => {
  it('runs every 3 seconds before level 30', () => {
    expect(farmerSkillIntervalSec(15)).toBe(3);
    expect(farmerSkillIntervalSec(29)).toBe(3);
  });

  it('runs every 0.5 seconds from level 30', () => {
    expect(farmerSkillIntervalSec(30)).toBe(0.5);
    expect(farmerSkillIntervalSec(34)).toBe(0.5);
  });

  it('runs every 0.25 seconds from level 35', () => {
    expect(farmerSkillIntervalSec(35)).toBe(0.25);
    expect(farmerSkillIntervalSec(1000)).toBe(0.25);
  });
});
