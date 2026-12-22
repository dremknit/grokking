/**
 * Share of a p×p map's variance (rows a, columns b) carried by the four 2D Fourier directions at
 * frequency k: a alone (k,0), b alone (0,k), a+b (k,k) and a−b (k,−k), each with its conjugate.
 */
export function waveShares(m: ArrayLike<number>, p: number, k: number) {
  let mean = 0;
  for (let i = 0; i < p * p; i++) mean += m[i];
  mean /= p * p;
  let ss = 0;
  for (let i = 0; i < p * p; i++) ss += (m[i] - mean) ** 2;
  const power = (u: number, v: number) => {
    let re = 0, im = 0;
    for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) {
      const th = (-2 * Math.PI * (u * a + v * b)) / p, x = m[a * p + b] - mean;
      re += x * Math.cos(th); im += x * Math.sin(th);
    }
    return (2 * (re * re + im * im)) / (p * p * ss || 1);   // ×2: the conjugate frequency carries the same power (Parseval)
  };
  return { a: power(k, 0), b: power(0, k), sum: power(k, k), diff: power(k, p - k) };
}
