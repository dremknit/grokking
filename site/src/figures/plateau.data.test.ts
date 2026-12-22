import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createLoader } from "../core/loader";
import { plateauRuns } from "./plateau";

const DATA = join(__dirname, "../../../data");
const fsFetch = async (url: string) => {
  try { return new Response(await readFile(join(DATA, url.replace(/^\/data\//, "")))); } catch { return new Response(null, { status: 404 }); }
};

describe("plateau figure data", async () => {
  const L = createLoader("/data/", fsFetch as any);
  const runs = await plateauRuns(L);
  it("has the three weight-decay runs at frac 0.3, seed 0", () => expect(runs.map(r => r.wd).sort()).toEqual([0, 0.3, 1]));
  it.each([0, 0.3, 1])("plotted final test_acc equals metrics.bin for wd %s", async (wd) => {
    const r = runs.find(x => x.wd === wd)!;
    const t = await L.table(await L.run(r.name), "metrics");
    const last = t.col("test_acc")[t.rows - 1];
    expect(r.test.ys[r.test.ys.length - 1]).toBeCloseTo(last, 6);
    expect(r.test.xs[r.test.xs.length - 1]).toBe(t.col("step")[t.rows - 1]);
  });
});
