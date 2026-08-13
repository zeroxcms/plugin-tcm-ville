import { describe, expect, it } from 'vitest';
import { createSoundEffects } from './sound.js';

class FakeAudioParam {
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
}

class FakeAudioNode {
  connect() {}
}

class FakeOscillator extends FakeAudioNode {
  constructor() {
    super();
    this.frequency = new FakeAudioParam();
  }

  start() {}
  stop() {}
}

class FakeGain extends FakeAudioNode {
  constructor() {
    super();
    this.gain = new FakeAudioParam();
  }
}

class FakeAudioContext {
  static instances = [];

  constructor() {
    this.state = 'suspended';
    this.currentTime = 1;
    this.destination = new FakeAudioNode();
    this.oscillators = [];
    FakeAudioContext.instances.push(this);
  }

  resume() {
    this.state = 'running';
    return Promise.resolve();
  }

  createOscillator() {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }

  createGain() { return new FakeGain(); }
}

function fakeRoot() {
  const handlers = new Map();
  return {
    addEventListener(type, fn) { handlers.set(type, fn); },
    fire(type) { handlers.get(type)?.(); },
  };
}

describe('farm sound effects', () => {
  it('waits for a gesture, plays distinct cues, and coalesces simultaneous plots', () => {
    FakeAudioContext.instances.length = 0;
    const root = fakeRoot();
    let now = 1000;
    const sound = createSoundEffects({ root, AudioContextClass: FakeAudioContext, now: () => now });

    expect(sound.needsWater()).toBe(false);
    expect(FakeAudioContext.instances).toHaveLength(0);

    root.fire('pointerdown');
    const context = FakeAudioContext.instances[0];
    expect(sound.needsWater()).toBe(true);
    expect(sound.needsWater()).toBe(false);
    expect(context.oscillators).toHaveLength(2);

    expect(sound.readyToHarvest()).toBe(true);
    expect(context.oscillators).toHaveLength(5);

    now += 121;
    expect(sound.needsWater()).toBe(true);
    expect(context.oscillators).toHaveLength(7);
  });
});
