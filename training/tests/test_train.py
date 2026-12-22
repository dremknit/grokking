import json
from training.config import RunConfig
from training.train import train

SMALL = dict(p=13, d_model=32, n_heads=4, d_mlp=64, frac=0.5, seed=0)


def _lines(run_dir):
    return [json.loads(l) for l in (run_dir / "metrics.jsonl").read_text().splitlines()]


def test_smoke_small(tmp_path):
    cfg = RunConfig(steps=300, **SMALL)
    run_dir = train(cfg, tmp_path, device="cpu")
    lines = _lines(run_dir)
    assert len(lines) == 31 and lines[0]["step"] == 0 and lines[-1]["step"] == 300
    assert lines[-1]["train_loss"] < lines[0]["train_loss"]
    assert set(lines[0]) == {"step", "train_loss", "test_loss", "train_acc", "test_acc", "sq_weights"}
    assert (run_dir / "ckpt" / "step_000000.pt").exists()
    assert (run_dir / "ckpt" / "step_000300.pt").exists()
    assert RunConfig.from_dict(json.loads((run_dir / "config.json").read_text())) == cfg


def test_resume(tmp_path):
    straight = _lines(train(RunConfig(steps=300, **SMALL), tmp_path / "a", device="cpu"))
    train(RunConfig(steps=150, **SMALL), tmp_path / "b", device="cpu")
    resumed = _lines(train(RunConfig(steps=300, **SMALL), tmp_path / "b", device="cpu", resume=True))
    assert [l["step"] for l in resumed] == [l["step"] for l in straight]
    for k in ("train_loss", "test_loss", "sq_weights"):
        assert abs(resumed[-1][k] - straight[-1][k]) < 1e-5 * max(1.0, abs(straight[-1][k]))


def test_loss_fn_on_default_device():
    import torch
    from training.device import get_device
    from training.train import loss_fn
    logits = torch.randn(8, 13, device=get_device(), requires_grad=True)
    loss = loss_fn(logits, torch.arange(8, device=get_device()))
    loss.backward()
    assert loss.dtype == torch.float64 and logits.grad.device.type == get_device().type


def test_densify_matches_straight(tmp_path):
    import torch
    from training.train import densify
    cfg = RunConfig(steps=300, **SMALL)
    a = train(cfg, tmp_path / "a", device="cpu", state_every=100)
    added = densify(a, 120, 180, every=10, device="cpu")
    assert added == [120, 130, 140, 150, 160, 170, 180]
    b = train(RunConfig(steps=150, **SMALL), tmp_path / "b", device="cpu")
    sa = torch.load(a / "ckpt" / "step_000150.pt")
    sb = torch.load(b / "ckpt" / "step_000150.pt")
    assert all(torch.allclose(sa[k], sb[k], atol=1e-6) for k in sa)


def test_densify_records_window_metrics(tmp_path):
    from training.train import densify
    a = train(RunConfig(steps=300, **SMALL), tmp_path, device="cpu", state_every=100)
    densify(a, 120, 180, every=10, device="cpu")
    rows = _lines_path(a / "dense_metrics.jsonl")
    assert [r["step"] for r in rows] == [120, 130, 140, 150, 160, 170, 180]
    assert set(rows[0]) == {"step", "train_loss", "test_loss", "train_acc", "test_acc", "sq_weights"}


def _lines_path(p):
    return [json.loads(l) for l in p.read_text().splitlines()]
