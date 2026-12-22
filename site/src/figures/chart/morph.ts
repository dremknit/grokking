/** Series on a log-x axis: resampling to a shared grid, and morphing between two series. */
export interface XY { xs: ArrayLike<number>; ys: ArrayLike<number> }
export interface Grid { xs: Float64Array; ys: Float64Array }

const L = (x: number) => Math.log10(Math.max(1, x));

export function logGrid(x0: number, x1: number, n: number): Float64Array {
  const g = new Float64Array(n), a = L(x0), b = L(x1);
  for (let i = 0; i < n; i++) g[i] = Math.pow(10, a + ((b - a) * i) / (n - 1));
  g[0] = x0; g[n - 1] = x1;
  return g;
}

/** Linear interpolation in log x (step 0 counts as step 1); values beyond the data hold the end value. */
export function resampleLog(s: XY, grid: ArrayLike<number>): Grid {
  const out = new Float64Array(grid.length), n = s.xs.length;
  let j = 0;
  for (let i = 0; i < grid.length; i++) {
    const x = L(grid[i]);
    while (j < n - 2 && L(s.xs[j + 1]) <= x) j++;
    const xa = L(s.xs[j]), xb = L(s.xs[Math.min(n - 1, j + 1)]);
    const t = xb > xa ? Math.min(1, Math.max(0, (x - xa) / (xb - xa))) : 1;
    out[i] = s.ys[j] + (s.ys[Math.min(n - 1, j + 1)] - s.ys[j]) * t;
  }
  return { xs: Float64Array.from(grid), ys: out };
}

export const MORPH_N = 256;

/** Both series resampled to MORPH_N log-spaced points over [1, max step], then lerped by t. */
export function morphSeries(a: XY, b: XY, t: number, n = MORPH_N): Grid {
  const x1 = Math.max(a.xs[a.xs.length - 1], b.xs[b.xs.length - 1]);
  const g = logGrid(1, x1, n);
  const ra = resampleLog(a, g), rb = resampleLog(b, g);
  if (t <= 0) return ra;
  if (t >= 1) return rb;
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) ys[i] = ra.ys[i] + (rb.ys[i] - ra.ys[i]) * t;
  return { xs: g, ys };
}
