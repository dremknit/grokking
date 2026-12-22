"""One command to rebuild everything: uv run python -m training.regenerate [--force]

train main -> sweep -> densify main around the transition -> export all -> manifest + size check.
"""

import argparse
import json
import shutil
from pathlib import Path

from .config import RunConfig
from .export import export_run, find_grok_step
from .report import load_metrics, plot_run
from .sweep import SWEEP, is_finished
from .train import densify, train

ROOT = Path(__file__).resolve().parents[3]
RUNS, DATA, REPORTS = (
    ROOT / "training" / "runs",
    ROOT / "data",
    ROOT / "training" / "reports",
)
MAIN = RunConfig()
BUDGET = 15_000_000


def transition_window(rows: list[dict]) -> tuple[int, int] | None:
    """Steps from the last time test_acc <= 0.05 before generalising to the first time >= 0.99, padded by 25% each side."""
    g = find_grok_step(rows, 0.99)
    if g is None:
        return None
    before = [r["step"] for r in rows if r["step"] < g and r["test_acc"] <= 0.05]
    a = before[-1] if before else 0
    pad = max(100, (g - a) // 4)
    return max(0, (a - pad) // 10 * 10), (g + pad) // 10 * 10


def size_table(
    sizes: dict[str, dict[str, int]], budget: int = BUDGET
) -> tuple[str, int, bool]:
    lines, total = [], 0
    for run, files in sizes.items():
        for f, n in sorted(files.items()):
            lines.append(f"{run:28s} {f:14s} {n / 1e6:8.3f} MB")
            total += n
    lines.append(f"{'TOTAL':43s} {total / 1e6:8.3f} MB (budget {budget / 1e6:.0f} MB)")
    return "\n".join(lines), total, total <= budget


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--force", action="store_true", help="retrain every run from scratch"
    )
    a = ap.parse_args()
    if a.force and RUNS.exists():
        shutil.rmtree(RUNS)
    for cfg in [MAIN] + [c for c in SWEEP if c != MAIN]:
        run_dir = RUNS / cfg.name
        if not is_finished(cfg, RUNS) or not (run_dir / "state").exists():
            print(f"train {cfg.name}", flush=True)
            train(cfg, RUNS, device="cpu")
    main_dir = RUNS / MAIN.name
    win = transition_window(load_metrics(main_dir))
    if win and not (main_dir / "dense_metrics.jsonl").exists():
        print(f"densify {MAIN.name} {win}", flush=True)
        densify(main_dir, *win, every=10)
    REPORTS.mkdir(exist_ok=True)
    sizes, manifest = {}, {"main": MAIN.name, "runs": []}
    for cfg in [MAIN] + [c for c in SWEEP if c != MAIN]:
        rd = RUNS / cfg.name
        sizes[cfg.name] = export_run(rd, DATA, full=(cfg == MAIN))
        st = plot_run(rd, REPORTS / f"{cfg.name}.png")
        manifest["runs"].append(
            {
                "name": cfg.name,
                "wd": cfg.wd,
                "frac": cfg.frac,
                "seed": cfg.seed,
                "grok_step": json.loads((DATA / cfg.name / "index.json").read_text())[
                    "grok_step"
                ],
                **{k: st[k] for k in ("train_acc_99_step", "final_test_acc")},
            }
        )
    (DATA / "manifest.json").write_text(json.dumps(manifest, indent=1))
    text, total, ok = size_table(sizes)
    print(text)
    if not ok:
        raise SystemExit(f"payload {total / 1e6:.2f} MB exceeds budget")


if __name__ == "__main__":
    main()
