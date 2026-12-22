"""Variant sweep. uv run python -m training.sweep [--out runs]"""

import argparse
import json
from pathlib import Path

from .config import RunConfig
from .train import train

SWEEP: list[RunConfig] = [
    RunConfig(wd=w, frac=f, seed=0) for w in (1.0, 0.3, 0.0) for f in (0.3, 0.5)
] + [RunConfig(wd=1.0, frac=0.3, seed=s) for s in (1, 2)]


def is_finished(cfg: RunConfig, out: Path) -> bool:
    m = Path(out) / cfg.name / "metrics.jsonl"
    if not m.exists():
        return False
    lines = [l for l in m.read_text().splitlines() if l.strip()]
    return bool(lines) and json.loads(lines[-1])["step"] == cfg.steps


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="runs")
    ap.add_argument("--device", default="cpu")
    a = ap.parse_args()
    for cfg in SWEEP:
        if is_finished(cfg, Path(a.out)):
            print(f"skip {cfg.name}", flush=True)
            continue
        print(f"run {cfg.name}", flush=True)
        train(cfg, Path(a.out), device=a.device, resume=True)


if __name__ == "__main__":
    main()
