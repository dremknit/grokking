"""Run report: grokking gate numbers and a two-panel PNG.

uv run python -m training.report <run_dir> <out.png>
"""

import json
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

TRAIN, TEST = "#2561ce", "#e15d18"


def load_metrics(run_dir: Path) -> list[dict]:
    return [
        json.loads(l)
        for l in (Path(run_dir) / "metrics.jsonl").read_text().splitlines()
        if l.strip()
    ]


def _first(rows, key, thr, stay=None):
    for i, r in enumerate(rows):
        if r[key] >= thr and (stay is None or all(q[key] >= stay for q in rows[i:])):
            return r["step"]
    return None


def gate_stats(run_dir: Path) -> dict:
    rows = load_metrics(run_dir)
    tr = _first(rows, "train_acc", 0.99)
    te = _first(rows, "test_acc", 0.99, stay=0.95)
    plateau_max = None
    if tr is not None and te is not None:
        mid = tr + (te - tr) / 2
        plateau_max = max(r["test_acc"] for r in rows if tr <= r["step"] <= mid)
    return {
        "train_acc_99_step": tr,
        "test_acc_99_step": te,
        "max_test_acc_before_half": plateau_max,
        "final_test_acc": rows[-1]["test_acc"],
        "final_step": rows[-1]["step"],
    }


def plot_run(run_dir: Path, out: Path) -> dict:
    rows = load_metrics(run_dir)
    st = gate_stats(run_dir)
    s = [max(r["step"], 1) for r in rows]
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(11, 3.8), dpi=150)
    a1.plot(s, [r["train_acc"] for r in rows], color=TRAIN, lw=1.6, label="train")
    a1.plot(s, [r["test_acc"] for r in rows], color=TEST, lw=1.6, label="test")
    a1.axhline(1 / 113, color="#999", lw=0.8, ls=":")
    a1.set(
        xscale="log",
        ylim=(-0.02, 1.02),
        xlabel="step (log)",
        ylabel="accuracy",
        title="Accuracy",
    )
    a2.plot(s, [r["train_loss"] for r in rows], color=TRAIN, lw=1.6, label="train")
    a2.plot(s, [r["test_loss"] for r in rows], color=TEST, lw=1.6, label="test")
    a2.set(
        xscale="log",
        yscale="log",
        xlabel="step (log)",
        ylabel="cross-entropy",
        title="Loss",
    )
    for ax in (a1, a2):
        ax.spines[["top", "right"]].set_visible(False)
        ax.legend(frameon=False)
    fig.suptitle(
        f"{Path(run_dir).name}: train≥99% @ {st['train_acc_99_step']}, test≥99% @ {st['test_acc_99_step']}, "
        f"final test {st['final_test_acc']:.4f}",
        fontsize=10,
    )
    fig.tight_layout()
    fig.savefig(out)
    plt.close(fig)
    return st


if __name__ == "__main__":
    print(json.dumps(plot_run(Path(sys.argv[1]), Path(sys.argv[2])), indent=2))
