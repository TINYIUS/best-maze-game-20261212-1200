// Seeded randomness (mulberry32): one seed makes one reproducible set of five labyrinths,
// which is what lets ?seed=N and the screenshot staging render the exact same maze every time.

/** Create a deterministic random source from a 32-bit seed. */
export function createRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    /** Integer in [0, bound). */
    int(bound) {
      return Math.floor(next() * bound);
    },
    /** Float in [min, max). */
    range(min, max) {
      return min + next() * (max - min);
    },
    /** A shuffled copy; the input array is left alone. */
    shuffled(items) {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    pick(items) {
      return items[Math.floor(next() * items.length)];
    },
  };
}
