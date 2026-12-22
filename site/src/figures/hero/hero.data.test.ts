import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createLoader } from "../../core/loader";

const DATA = join(__dirname, "../../../../data");
const fsFetch = async (url: string) => {
  try { return new Response(await readFile(join(DATA, url.replace(/^\/data\//, "")))); } catch { return new Response(null, { status: 404 }); }
};

describe("hero data agrees with the metrics", async () => {
  const L = createLoader("/data/", fsFetch as any);
  const man = await L.manifest();
  const idx = await L.run(man.main);
  const [pred, mask, metrics] = [await L.blob(idx, "hero_pred"), await L.blob(idx, "train_mask"), await L.table(idx, "metrics")];
  const p = idx.p, n = p * p;
  const accAt = (frame: number) => {
    let ok = 0, tot = 0;
    for (let i = 0; i < n; i++) if (!mask[i]) { tot++; if (pred[frame * n + i] === ((Math.floor(i / p) + (i % p)) % p)) ok++; }
    return ok / tot;
  };
  const metricAcc = (step: number) => {
    const s = metrics.col("step"), a = metrics.col("test_acc");
    const j = s.findIndex(v => v === step);
    return j >= 0 ? a[j] : null;
  };
  it.each([0.25, 0.5, 0.75, 1])("frame at %s of the run matches test_acc", (q) => {
    const frame = Math.min(idx.steps.length - 1, Math.round(q * (idx.steps.length - 1)));
    const step = idx.steps[frame];
    const m = metricAcc(step);
    if (m === null) return; // log-spaced early checkpoints have no exact metrics row
    expect(Math.abs(accAt(frame) - m)).toBeLessThan(0.005);
  });
  it("last frame is fully correct on held-out cells", () => {
    expect(accAt(idx.steps.length - 1)).toBeGreaterThan(0.995);
  });
});
