import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createLoader, DataUnavailable, halfToFloat } from "./loader";

const FIX = join(__dirname, "__fixtures__");
const fsFetch = async (url: string) => {
  try { return new Response(await readFile(join(FIX, url.replace(/^\/data\//, "")))); }
  catch { return new Response(null, { status: 404 }); }
};

describe("loader", async () => {
  const expected = JSON.parse(await readFile(join(FIX, "expected.json"), "utf8"));
  const L = createLoader("/data/", fsFetch as any);

  it("decodes uint8 blobs exactly as the exporter wrote them", async () => {
    const idx = await L.run(expected.run);
    const pred = await L.blob(idx, "hero_pred");
    expect(Array.from(pred.slice(0, 20))).toEqual(expected.hero_pred_head);
  });
  it("decodes float16 blobs", async () => {
    const idx = await L.run(expected.run);
    const fn = await L.blob(idx, "freq_norms");
    expected.freq_norms_head.forEach((v: number, i: number) => expect(fn[i]).toBeCloseTo(v, 6));
  });
  it("reads the metrics table by column", async () => {
    const idx = await L.run(expected.run);
    const t = await L.table(idx, "metrics");
    expect(t.rows).toBe(idx.metrics.rows);
    expect(t.col("step")[0]).toBe(expected.metrics_row0[0]);
    expect(t.col("test_acc")[t.rows - 1]).toBeCloseTo(expected.metrics_last[4], 6);
  });
  it("rejects with DataUnavailable on a 404", async () => {
    await expect(L.run("no_such_run")).rejects.toBeInstanceOf(DataUnavailable);
  });
  it("halfToFloat handles normals, subnormals and zero", () => {
    expect(halfToFloat(0x3c00)).toBe(1);
    expect(halfToFloat(0xc000)).toBe(-2);
    expect(halfToFloat(0x0001)).toBeCloseTo(5.96e-8, 10);
    expect(halfToFloat(0)).toBe(0);
  });
});
