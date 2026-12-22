/** Figure colour system (spec §6). Dark-stage maps = palette B; white-stage categorical = palette A. */
export type RGB = [number, number, number];

const toSrgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function oklchToLin(L: number, C: number, h: number): RGB {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const inGamut = (c: RGB) => c.every(v => v >= -1e-4 && v <= 1 + 1e-4);
function maxChroma(L: number, h: number) {
  let lo = 0, hi = 0.4;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; inGamut(oklchToLin(L, m, h)) ? (lo = m) : (hi = m); }
  return lo;
}
export function oklch(L: number, C: number, h: number): RGB {
  return oklchToLin(L, C, h).map(v => Math.round(Math.min(1, Math.max(0, toSrgb(Math.min(1, Math.max(0, v))))) * 255)) as RGB;
}
export function oklabOf([r, g, b]: RGB): RGB {
  const [R, G, B] = [r, g, b].map(v => toLin(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const deltaE = (p: RGB, q: RGB) => { const a = oklabOf(p), b = oklabOf(q); return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };

/** Reparametrise a periodic map so equal t-steps give equal OKLab distance. */
function equalize(fn: (t: number) => RGB): (t: number) => RGB {
  const N = 1024, cum = [0];
  let prev = fn(0);
  for (let i = 1; i <= N; i++) { const c = fn(i / N); cum.push(cum[i - 1] + deltaE(prev, c)); prev = c; }
  const total = cum[N];
  const table: RGB[] = Array.from({ length: 2048 }, (_, j) => {
    const target = (j / 2048) * total;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; cum[m] <= target ? (lo = m) : (hi = m); }
    const f = (target - cum[lo]) / Math.max(1e-9, cum[hi] - cum[lo]);
    return fn((lo + f) / N);
  });
  return t => table[Math.floor((((t % 1) + 1) % 1) * 2048) % 2048];
}

/** Cyclic map for residues mod p (dark stage): lightness swings once per turn so half-turns stay distinguishable without hue. */
export const cyclicB = equalize(t => {
  const L = 0.7 + 0.13 * Math.cos(t * 2 * Math.PI), h = (t * 360 + 235) % 360;
  return oklch(L, Math.min(0.16, 0.92 * maxChroma(L, h)), h);
});

function ramp(L0: number, L1: number, h: number, cPeak: number) {
  return (t: number): RGB => {
    const L = L0 + (L1 - L0) * t;
    const C = Math.min(cPeak * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) + 0.01, maxChroma(L, h) * 0.98);
    return oklch(L, C, h);
  };
}
/** Sequential (dark stage): stage → sky → near-white. */
export const seqB = ramp(0.2, 0.96, 215, 0.15);

function diverging(neg: { L: number; C: number; h: number }, pos: { L: number; C: number; h: number }, Lm: number) {
  return (t: number): RGB => {
    const s = Math.min(1, Math.abs(t)), pole = t < 0 ? neg : pos;
    const L = Lm + (pole.L - Lm) * s;
    return oklch(L, Math.min(pole.C * s ** 0.9, maxChroma(L, pole.h) * 0.98), pole.h);
  };
}
/** Diverging, dark stage: sky ← stage grey → rose. */
export const divB = diverging({ L: 0.8, C: 0.14, h: 230 }, { L: 0.74, C: 0.17, h: 10 }, 0.25);
/** Diverging, white stage: cobalt ← near-white → ember. */
export const divA = diverging({ L: 0.42, C: 0.17, h: 262 }, { L: 0.55, C: 0.19, h: 40 }, 0.97);

export const CAT_A = { train: "#2561ce", test: "#e15d18", teal: "#05a388", plum: "#961770" } as const;
export const CAT_B = { sky: "#20a9f1", crimson: "#c43448", lime: "#9aa922", violet: "#8a45d5" } as const;
export const STAGE = "#0f1217";

/** RGBA lookup table for a map over t ∈ [lo, hi]. */
export function lut(fn: (t: number) => RGB, n = 256, lo = 0, hi = 1): Uint8Array {
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = fn(lo + ((hi - lo) * i) / (n - 1));
    out.set([c[0], c[1], c[2], 255], i * 4);
  }
  return out;
}
export const rgbCss = ([r, g, b]: RGB, a = 1) => (a === 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`);
