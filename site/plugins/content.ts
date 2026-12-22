import { readFileSync, existsSync } from "node:fs";
import { decorateGrok } from "./grok";
import { join } from "node:path";
import katex from "katex";
import type { Plugin } from "vite";
import { waveShares } from "./neuronFourier";

type Row = Record<string, number>;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (x: number, d = 1) => `${(100 * x).toFixed(d)}%`;

function readTable(dir: string, t: { file: string; offset: number; rows: number; fields: string[] }): Row[] {
  const buf = readFileSync(join(dir, t.file));
  const f = new Float32Array(buf.buffer.slice(buf.byteOffset + t.offset, buf.byteOffset + t.offset + t.rows * t.fields.length * 4));
  return Array.from({ length: t.rows }, (_, i) => Object.fromEntries(t.fields.map((k, j) => [k, f[i * t.fields.length + j]])));
}

const listing = (xs: (string | number)[]) => xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** Every number the prose quotes is computed here from /data. */
export function buildContext(dataDir: string): Record<string, string> {
  const manifest = JSON.parse(readFileSync(join(dataDir, "manifest.json"), "utf8"));
  const runIdx = (name: string) => JSON.parse(readFileSync(join(dataDir, name, "index.json"), "utf8"));
  const main = runIdx(manifest.main);
  const rows = readTable(join(dataDir, manifest.main), main.metrics);
  const p = main.p, n = p * p, nTrain = Math.round(main.config.frac * n);
  const train99 = rows.find(r => r.train_acc >= 0.99)!.step;
  const grok = main.grok_step as number;
  const at = (s: number) => rows.reduce((a, r) => Math.abs(r.step - s) < Math.abs(a.step - s) ? r : a);
  const plateau = rows.filter(r => r.step >= train99 && r.step <= train99 + (grok - train99) / 2);
  const runGrok = (wd: number, frac: number, seed = 0) => {
    const r = manifest.runs.find((x: any) => x.wd === wd && x.frac === frac && x.seed === seed);
    if (!r) { console.warn(`content: run wd${wd} frac${frac} seed${seed} not exported yet`); return `[pending]`; }
    return r.grok_step == null ? `never groks within ${fmt(main.config.steps)} steps` : `groks at step ${fmt(r.grok_step)}`;
  };
  const ph = main.phases ?? { memorization: [0, 0], circuit: [0, 0], cleanup: [0, 0] };
  const seeds = manifest.runs.filter((x: any) => x.wd === 1 && x.frac === 0.3).sort((a: any, b: any) => a.seed - b.seed);
  // §6: average 2D-Fourier shares of the exported neurons' final activation maps at their dominant frequency
  const nb = main.blobs?.neurons;
  let nShares = { a: NaN, b: NaN, sum: NaN, diff: NaN };
  if (nb) {
    const buf = readFileSync(join(dataDir, manifest.main, nb.file));
    const [T, N] = nb.shape, cell = p * p, last = T - 1;
    const acc = { a: 0, b: 0, sum: 0, diff: 0 };
    for (let j = 0; j < N; j++) {
      const u8 = buf.subarray(nb.offset + (last * N + j) * cell, nb.offset + (last * N + j + 1) * cell);
      const sh = waveShares(u8, p, nb.dominant[j]);
      acc.a += sh.a / N; acc.b += sh.b / N; acc.sum += sh.sum / N; acc.diff += sh.diff / N;
    }
    nShares = acc;
  }
  // §8: progress measures (restricted/excluded loss) at checkpoint steps
  const prog = main.progress ? readTable(join(dataDir, manifest.main), main.progress) : [];
  const inCirc = prog.filter(r => r.step >= ph.circuit[0] && r.step <= ph.circuit[1]);
  const exMin = inCirc.length ? inCirc.reduce((a, r) => (r.excluded_loss < a.excluded_loss ? r : a)) : null;
  const progAt = (st: number) => prog.reduce((a, r) => (Math.abs(r.step - st) < Math.abs(a.step - st) ? r : a), prog[0]);
  const rLow = prog.find(r => r.step > ph.memorization[1] && r.restricted_loss < 0.1) ?? null;
  const sig = (x: number) => (x >= 10 ? Math.round(x).toString() : x >= 0.1 ? x.toFixed(1) : x.toPrecision(1));
  return {
    excl_min: exMin ? sig(exMin.excluded_loss) : "[pending]", excl_min_step: exMin ? fmt(exMin.step) : "[pending]",
    excl_circ_end: prog.length ? sig(progAt(ph.circuit[1]).excluded_loss) : "[pending]",
    restr_low_step: rLow ? fmt(rLow.step) : "[pending]", test_at_restr_low: rLow ? sig(at(rLow.step).test_loss) : "[pending]",
    neuron_single: pct(nShares.a + nShares.b, 0), neuron_sum: pct(nShares.sum, 0), neuron_diff: pct(nShares.diff, 0),
    p: String(p), n_pairs: fmt(n), n_train: fmt(nTrain), n_test: fmt(n - nTrain), steps: fmt(main.config.steps),
    train99: fmt(train99), grok_step: fmt(grok), grok_ratio: String(Math.round(grok / train99)),
    chance: pct(1 / p), plateau_max_acc: pct(Math.max(...plateau.map(r => r.test_acc))),
    final_test_acc: pct(rows[rows.length - 1].test_acc, 2),
    key_freqs: listing(main.key_freqs), key_set: main.key_freqs.join(", "), n_keys: String(main.key_freqs.length), k0: String(main.key_freqs[0]),
    fve: pct(main.fve), n_restricted_terms: String(4 * main.key_freqs.length),
    sqw_train99: fmt(at(train99).sq_weights), sqw_peak: fmt(Math.max(...rows.map(r => r.sq_weights))), sqw_grok_pct_peak: pct(at(grok).sq_weights / Math.max(...rows.map(r => r.sq_weights)), 0), sqw_grok: fmt(at(grok).sq_weights), sqw_final: fmt(rows[rows.length - 1].sq_weights),
    mem_end: fmt(ph.memorization[1]), circ_end: fmt(ph.circuit[1]), clean_end: fmt(ph.cleanup[1]),
    grok_wd03: runGrok(0.3, 0.3), grok_wd0: runGrok(0, 0.3), grok_frac05: runGrok(1, 0.5),
    wd0_final: (() => { const r = manifest.runs.find((x: any) => x.wd === 0 && x.frac === 0.3 && x.seed === 0); return r ? pct(r.final_test_acc) : "[pending]"; })(),
    grok_seeds: listing(seeds.map((s: any) => s.grok_step == null ? "never" : fmt(s.grok_step))),
  };
}

const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export function renderMath(html: string): string {
  return html
    .replace(/<div class="m d">([\s\S]*?)<\/div>/g, (_, tex) => `<div class="math-display">${katex.renderToString(decode(tex.trim()), { displayMode: true, output: "htmlAndMathml" })}</div>`)
    .replace(/<span class="m">([\s\S]*?)<\/span>/g, (_, tex) => katex.renderToString(decode(tex.trim()), { output: "htmlAndMathml" }));
}

export function fillTokens(html: string, ctx: Record<string, string>): string {
  return html.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
    if (!(k in ctx)) throw new Error(`content: unknown token {{${k}}}`);
    return ctx[k];
  });
}

export function contentPlugin(dataDir: string): Plugin {
  return {
    name: "grok-content",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if (!existsSync(join(dataDir, "manifest.json"))) throw new Error("content: data/manifest.json missing — run `uv run python -m training.regenerate`");
        return decorateGrok(renderMath(fillTokens(html, buildContext(dataDir))));
      },
    },
  };
}
