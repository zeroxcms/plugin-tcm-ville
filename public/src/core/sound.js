// Small Web Audio cues for farm jobs that have just become actionable.
//
// The sounds are synthesised so the game does not need another approved asset.
// Browsers only allow audio after a user gesture, so the context is created and
// resumed from pointer/keyboard input rather than during boot.

const QUIET = 0.0001;
const CUE_GAP_MS = 120;

export function createSoundEffects({
  root = globalThis,
  AudioContextClass = root.AudioContext || root.webkitAudioContext,
  now = () => root.performance?.now?.() ?? Date.now(),
} = {}) {
  let context = null;
  const lastCueAt = new Map();

  function unlock() {
    if (!AudioContextClass) return;
    context ||= new AudioContextClass();
    if (context.state !== 'running') context.resume().catch(() => {});
  }

  root.addEventListener?.('pointerdown', unlock, { passive: true });
  root.addEventListener?.('keydown', unlock);

  function play(kind, notes) {
    if (!context || context.state !== 'running') return false;

    const at = now();
    if (at - (lastCueAt.get(kind) ?? -Infinity) < CUE_GAP_MS) return false;
    lastCueAt.set(kind, at);

    const base = context.currentTime + 0.01;
    for (const note of notes) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const startsAt = base + note.delay;
      const endsAt = startsAt + note.duration;

      oscillator.type = note.type;
      oscillator.frequency.setValueAtTime(note.from, startsAt);
      oscillator.frequency.exponentialRampToValueAtTime(note.to ?? note.from, endsAt);
      gain.gain.setValueAtTime(QUIET, startsAt);
      gain.gain.exponentialRampToValueAtTime(note.volume, startsAt + 0.018);
      gain.gain.exponentialRampToValueAtTime(QUIET, endsAt);

      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(startsAt);
      oscillator.stop(endsAt + 0.02);
    }
    return true;
  }

  return {
    // Two soft falling droplets: a prompt, not an alarm.
    needsWater: () => play('water', [
      { delay: 0, duration: 0.16, from: 620, to: 390, volume: 0.035, type: 'sine' },
      { delay: 0.11, duration: 0.18, from: 500, to: 300, volume: 0.03, type: 'sine' },
    ]),

    // A short rising triad makes harvest readiness distinct from watering.
    readyToHarvest: () => play('harvest', [
      { delay: 0, duration: 0.22, from: 523.25, volume: 0.032, type: 'triangle' },
      { delay: 0.08, duration: 0.24, from: 659.25, volume: 0.036, type: 'triangle' },
      { delay: 0.16, duration: 0.28, from: 783.99, volume: 0.04, type: 'triangle' },
    ]),

    unlock,
  };
}
