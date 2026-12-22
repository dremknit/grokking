import json
import math
from training.report import plot_run, gate_stats


def _write(run_dir, rows):
    run_dir.mkdir(parents=True)
    (run_dir / "metrics.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))


def _rows(train_at, test_at, n=1000):
    rows = []
    for s in range(0, n * 10 + 1, 10):
        rows.append({"step": s, "train_loss": 1.0, "test_loss": 1.0, "sq_weights": 1.0,
                     "train_acc": 1.0 if s >= train_at else 0.5,
                     "test_acc": 1.0 if s >= test_at else 0.01})
    return rows


def test_gate_stats(tmp_path):
    _write(tmp_path / "r", _rows(100, 5000))
    st = gate_stats(tmp_path / "r")
    assert st["train_acc_99_step"] == 100 and st["test_acc_99_step"] == 5000
    assert st["final_test_acc"] == 1.0 and st["max_test_acc_before_half"] <= 0.05


def test_gate_stats_never(tmp_path):
    _write(tmp_path / "r", _rows(100, 10**9))
    st = gate_stats(tmp_path / "r")
    assert st["test_acc_99_step"] is None


def test_plot_run_writes_png(tmp_path):
    _write(tmp_path / "r", _rows(100, 5000))
    out = tmp_path / "x.png"
    plot_run(tmp_path / "r", out)
    assert out.stat().st_size > 10_000
