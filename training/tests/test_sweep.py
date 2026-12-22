import json
from training.sweep import SWEEP, is_finished
from training.config import RunConfig


def test_sweep_composition():
    keys = {(c.wd, c.frac, c.seed) for c in SWEEP}
    assert len(SWEEP) == 8 == len(keys)
    assert {(w, f, 0) for w in (0.0, 0.3, 1.0) for f in (0.3, 0.5)} <= keys
    assert {(1.0, 0.3, 1), (1.0, 0.3, 2)} <= keys


def test_is_finished(tmp_path):
    cfg = RunConfig(steps=20)
    d = tmp_path / cfg.name
    assert not is_finished(cfg, tmp_path)
    d.mkdir()
    (d / "metrics.jsonl").write_text(json.dumps({"step": 10}) + "\n")
    assert not is_finished(cfg, tmp_path)
    (d / "metrics.jsonl").write_text(json.dumps({"step": 10}) + "\n" + json.dumps({"step": 20}) + "\n")
    assert is_finished(cfg, tmp_path)
