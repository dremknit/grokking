export class DataUnavailable extends Error {}

export interface TableMeta { file: string; offset: number; rows: number; fields: string[]; dtype: "float32" }
export interface BlobMeta {
  file: string; offset: number; shape: number[]; dtype: "uint8" | "float16" | "float32";
  lo?: number | number[]; hi?: number | number[]; steps?: number[]; ids?: number[]; dominant?: number[];
}
export type Phases = { memorization: [number, number]; circuit: [number, number]; cleanup: [number, number] };
export interface RunIndex {
  run: string; p: number; config: Record<string, unknown>; grok_step: number | null; phases: Phases | null;
  key_freqs: number[]; alpha: Record<string, number>; fve: number | null; steps: number[];
  metrics: TableMeta; progress: TableMeta | null; blobs: Record<string, BlobMeta>;
}
export interface Manifest { main: string; runs: { name: string; wd: number; frac: number; seed: number; grok_step: number | null }[] }
export interface Table { fields: string[]; rows: number; col(name: string): Float32Array }

export function halfToFloat(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * f * 2 ** -24;
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

type Fetch = (url: string) => Promise<Response>;

export function createLoader(base: string, fetchFn: Fetch = (u) => fetch(u)) {
  const files = new Map<string, Promise<ArrayBuffer>>();
  const json = new Map<string, Promise<unknown>>();
  const get = async (url: string) => {
    let r: Response;
    try { r = await fetchFn(url); } catch (e) { throw new DataUnavailable(`${url}: ${(e as Error).message}`); }
    if (!r.ok) throw new DataUnavailable(`${url}: HTTP ${r.status}`);
    return r;
  };
  const getJson = <T>(url: string): Promise<T> => {
    if (!json.has(url)) json.set(url, get(url).then(r => r.json()));
    const p = json.get(url) as Promise<T>;
    p.catch(() => json.delete(url));
    return p;
  };
  const getBuf = (url: string) => {
    if (!files.has(url)) files.set(url, get(url).then(r => r.arrayBuffer()));
    const p = files.get(url)!;
    p.catch(() => files.delete(url));
    return p;
  };
  const url = (run: string, file: string) => `${base}${run}/${file}`;

  return {
    manifest: () => getJson<Manifest>(`${base}manifest.json`),
    run: (name: string) => getJson<RunIndex>(url(name, "index.json")),
    async blob(idx: RunIndex, name: string): Promise<Uint8Array | Float32Array> {
      const b = idx.blobs[name];
      if (!b) throw new DataUnavailable(`${idx.run}: no blob ${name}`);
      const buf = await getBuf(url(idx.run, b.file));
      const n = b.shape.reduce((a, c) => a * c, 1);
      if (b.dtype === "uint8") return new Uint8Array(buf, b.offset, n);
      if (b.dtype === "float32") return new Float32Array(buf, b.offset, n);
      const h = new Uint16Array(buf, b.offset, n), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = halfToFloat(h[i]);
      return out;
    },
    async table(idx: RunIndex, which: "metrics" | "progress"): Promise<Table> {
      const t = idx[which];
      if (!t) throw new DataUnavailable(`${idx.run}: no ${which} table`);
      const buf = await getBuf(url(idx.run, t.file));
      const data = new Float32Array(buf, t.offset, t.rows * t.fields.length);
      const cols = new Map<string, Float32Array>();
      return {
        fields: t.fields, rows: t.rows,
        col(name) {
          if (!cols.has(name)) {
            const j = t.fields.indexOf(name);
            if (j < 0) throw new Error(`no field ${name}`);
            const c = new Float32Array(t.rows);
            for (let i = 0; i < t.rows; i++) c[i] = data[i * t.fields.length + j];
            cols.set(name, c);
          }
          return cols.get(name)!;
        },
      };
    },
  };
}

export type Loader = ReturnType<typeof createLoader>;
export const loader = createLoader(`${import.meta.env?.BASE_URL ?? "/"}data/`);
