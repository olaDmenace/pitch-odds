// Tick-bar maths. A bar is a row of equal ticks; these decide how many are filled. Kept pure
// (and unit-tested) because a 30-tick 1X2 row that shows 17 + 7 + 7 ticks is a visible lie
// about probabilities that sum to one.

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

/** Filled ticks for a single 0..1 value. A non-zero value always shows at least one tick. */
export function filledTicks(value: number, ticks = 30): number {
  const v = clamp01(value)
  const n = Math.round(v * ticks)
  return v > 0 && n === 0 ? 1 : n
}

/** Split `total` ticks across parts in proportion (largest remainder), so the runs always add
 *  up to exactly `total` and every non-zero part keeps at least one tick. */
export function splitTicks(parts: number[], total = 30): number[] {
  const clean = parts.map((p) => (Number.isFinite(p) && p > 0 ? p : 0))
  const sum = clean.reduce((a, b) => a + b, 0)
  if (sum === 0) return clean.map(() => 0)
  const exact = clean.map((p) => (p / sum) * total)
  const out = exact.map((e, i) => (clean[i] > 0 ? Math.max(1, Math.floor(e)) : 0))
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac)
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i]++
  // The at-least-one floor can overshoot on tiny parts: take the excess off the largest run.
  while (left < 0) {
    const big = out.indexOf(Math.max(...out))
    out[big]--
    left++
  }
  return out
}

/** Whole-percent display value (0..100) for a 0..1 probability. */
export const pctInt = (p: number) => Math.round(clamp01(p) * 100)
