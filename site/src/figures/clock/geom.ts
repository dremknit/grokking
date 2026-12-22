/** Clock-face geometry. Angles run clockwise from 12 o'clock, in radians. */
const TAU = Math.PI * 2;
const mod = (x: number, p: number) => ((x % p) + p) % p;

export const valueAngle = (v: number, p: number) => (TAU * mod(v, p)) / p;

/** Nearest value for a pointer at offset (dx, dy) from the centre, with screen y pointing down. */
export const angleValue = (dx: number, dy: number, p: number) => {
  const a = mod(Math.atan2(dx, -dy), TAU);
  return mod(Math.round((a / TAU) * p), p);
};

/** Slider keys on a dial: arrows ±1 and PageUp/PageDown ±10, all wrapping; Home and End jump to 0 and p−1. */
export const stepValue = (v: number, key: string, p: number): number | null => {
  switch (key) {
    case "ArrowRight": case "ArrowUp": return mod(v + 1, p);
    case "ArrowLeft": case "ArrowDown": return mod(v - 1, p);
    case "PageUp": return mod(v + 10, p);
    case "PageDown": return mod(v - 10, p);
    case "Home": return 0;
    case "End": return p - 1;
    default: return null;
  }
};

/** Point on a circle of radius r for a dial angle. */
export const polar = (r: number, ang: number): [number, number] => [r * Math.sin(ang), -r * Math.cos(ang)];

/** SVG path for a clockwise arc of radius r from angle a0 sweeping `sweep` radians (0 ≤ sweep < 2π). */
export const arcPath = (r: number, a0: number, sweep: number) => {
  if (sweep <= 1e-6) return "";
  const s = Math.min(sweep, TAU - 1e-4);
  const [x0, y0] = polar(r, a0), [x1, y1] = polar(r, a0 + s);
  return `M${x0.toFixed(4)} ${y0.toFixed(4)}A${r} ${r} 0 ${s > Math.PI ? 1 : 0} 1 ${x1.toFixed(4)} ${y1.toFixed(4)}`;
};
