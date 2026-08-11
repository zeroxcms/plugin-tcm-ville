// Smallest thing that lets the 3D world and the DOM UI react to the same state.

export function createEmitter() {
  const map = new Map();
  return {
    on(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
      return () => map.get(type).delete(fn);
    },
    emit(type, payload) {
      const set = map.get(type);
      if (set) for (const fn of [...set]) fn(payload);
      const all = map.get('*');
      if (all) for (const fn of [...all]) fn(type, payload);
    },
  };
}
