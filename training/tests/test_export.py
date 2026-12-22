import json
import numpy as np
import pytest
from training.config import RunConfig
from training.train import train
from training.export import select_checkpoints, quantize_u8, dequantize_u8, export_run, find_grok_step, find_phases

SCHEMA_KEYS = {"run", "p", "config", "grok_step", "phases", "phases_rule", "key_freqs", "alpha", "fve", "steps", "metrics", "progress", "blobs"}


def test_select_checkpoints():
    # real layout after densify: every 100 steps, every 10 inside the transition window
    steps = sorted(set(range(0, 40001, 100)) | set(range(8000, 12001, 10)))
    acc = {s: 1 / (1 + np.exp(-(s - 10000) / 400)) for s in steps}
    sel = select_checkpoints(steps, acc, n=250)
    assert len(sel) <= 250 and sel[0] == 0 and sel[-1] == 40000
    assert sel == sorted(set(sel)) and set(sel) <= set(steps)
    lo = min(s for s in steps if acc[s] >= 0.1)
    hi = min(s for s in steps if acc[s] >= 0.9)
    assert sum(lo <= s <= hi for s in sel) >= 0.3 * len(sel)


def test_quantize_roundtrip():
    x = np.random.default_rng(0).uniform(-3, 5, size=1000)
    q, meta = quantize_u8(x, -3, 5)
    assert q.dtype == np.uint8
    assert np.abs(dequantize_u8(q, meta) - x).max() <= 8 / 255 + 1e-9


def _rows(test_acc):
    return [{"step": i * 10, "train_acc": 1.0 if i > 5 else 0.0, "test_acc": a, "train_loss": 1.0, "test_loss": 1.0,
             "sq_weights": 100.0 - i * 0.01} for i, a in enumerate(test_acc)]


def test_never_grokked_has_no_grok_step_or_phases():
    rows = _rows([0.01] * 500)
    assert find_grok_step(rows) is None
    assert find_phases(rows, {"step": [0, 100], "restricted_loss": [5.0, 4.0]}, None) is None


def test_grok_step_requires_staying():
    acc = [0.01] * 100 + [0.97] * 5 + [0.2] * 50 + [0.99] * 100
    assert find_grok_step(_rows(acc)) == 155 * 10


@pytest.fixture(scope="module")
def small_export(tmp_path_factory):
    tmp = tmp_path_factory.mktemp("exp")
    run_dir = train(RunConfig(p=13, d_model=32, n_heads=4, d_mlp=64, frac=0.5, steps=300), tmp / "runs", device="cpu")
    sizes = export_run(run_dir, tmp / "data", full=True, n_ckpt=40, n_neuron_steps=10, n_neurons=6)
    return tmp / "data" / run_dir.name, sizes


def test_export_small_run_schema(small_export):
    out, sizes = small_export
    idx = json.loads((out / "index.json").read_text())
    assert SCHEMA_KEYS <= set(idx)
    assert idx["p"] == 13 and idx["steps"][0] == 0 and idx["steps"][-1] == 300
    for name in ("hero_pred", "hero_pc", "train_mask", "freq_norms", "circles", "neurons"):
        b = idx["blobs"][name]
        nbytes = int(np.prod(b["shape"])) * np.dtype(b["dtype"]).itemsize
        assert b["offset"] + nbytes <= (out / b["file"]).stat().st_size, name
    assert idx["blobs"]["hero_pred"]["shape"] == [len(idx["steps"]), 13, 13]
    assert sum(sizes.values()) == sum(f.stat().st_size for f in out.iterdir())


def test_export_hero_matches_metrics(small_export):
    out, _ = small_export
    idx = json.loads((out / "index.json").read_text())
    b = idx["blobs"]["hero_pred"]
    pred = np.fromfile(out / b["file"], np.uint8, count=int(np.prod(b["shape"])), offset=b["offset"]).reshape(b["shape"])
    m = idx["metrics"]
    rows = np.fromfile(out / m["file"], "<f4", count=m["rows"] * len(m["fields"]), offset=m["offset"]).reshape(m["rows"], -1)
    f = m["fields"].index
    last = rows[rows[:, f("step")] == idx["steps"][-1]][0]
    mb = idx["blobs"]["train_mask"]
    mask = np.fromfile(out / mb["file"], np.uint8, count=169, offset=mb["offset"]).reshape(13, 13).astype(bool)
    a, bb = np.divmod(np.arange(169), 13)
    correct = (pred[-1].ravel() == (a + bb) % 13)
    assert abs(correct[~mask.ravel()].mean() - last[f("test_acc")]) < 1e-6


def test_merge_dense_overrides_window():
    from training.export import merge_dense
    rows = [{"step": s, "test_acc": 0.0} for s in range(0, 101, 10)]
    dense = [{"step": s, "test_acc": 1.0} for s in range(40, 61, 10)]
    out = merge_dense(rows, dense)
    assert [r["step"] for r in out] == list(range(0, 101, 10))
    assert [r["test_acc"] for r in out] == [0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0]
    assert merge_dense(rows, []) == rows
