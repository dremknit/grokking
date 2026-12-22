"""Full-batch AdamW training with dense checkpoints and metrics.

uv run python -m training.train --wd 1.0 --frac 0.3 --seed 0 [--steps N] [--resume]
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

from .config import RunConfig
from .data import make_dataset
from .device import get_device
from .model import Transformer

LOG_EVERY = 10
DENSE_EVERY = 100
STATE_EVERY = 1000


def checkpoint_steps(total: int) -> set[int]:
    early = set(np.unique(np.geomspace(1, 1000, 60).astype(int)).tolist())
    return (
        {0, total}
        | {s for s in early if s <= total}
        | set(range(0, total + 1, DENSE_EVERY))
    )


def loss_fn(logits: torch.Tensor, labels: torch.Tensor) -> torch.Tensor:
    # float64 on CPU: MPS has no float64, and float32 log-softmax floors the loss during cleanup.
    return F.cross_entropy(logits.cpu().double(), labels.cpu())


def _metrics(model, x, y, tr, te, step):
    with torch.no_grad():
        logits = model(x)
        out = {"step": step}
        for name, idx in (("train", tr), ("test", te)):
            lg = logits[idx]
            out[f"{name}_loss"] = loss_fn(lg, y[idx]).item()
            out[f"{name}_acc"] = (lg.argmax(-1) == y[idx]).float().mean().item()
        out["sq_weights"] = sum(p.pow(2).sum() for p in model.parameters()).item()
    return out


def _setup(cfg: RunConfig, dev: torch.device):
    torch.manual_seed(cfg.seed)
    model = Transformer(cfg).to(dev)
    opt = torch.optim.AdamW(
        model.parameters(), lr=cfg.lr, weight_decay=cfg.wd, betas=cfg.betas
    )
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: min(1.0, (s + 1) / max(1, cfg.warmup))
    )
    x, y, tr, te = make_dataset(cfg.p, cfg.frac, cfg.seed)
    return model, opt, sched, x.to(dev), y.to(dev), tr.to(dev), te.to(dev)


def _step(model, opt, sched, xt, yt):
    loss = loss_fn(model(xt), yt)
    opt.zero_grad(set_to_none=True)
    loss.backward()
    opt.step()
    sched.step()
    return loss


def _full_state(model, opt, sched, step):
    return {
        "model": model.state_dict(),
        "opt": opt.state_dict(),
        "sched": sched.state_dict(),
        "step": step,
    }


def _model_state(model):
    return {k: v.detach().cpu() for k, v in model.state_dict().items()}


def train(
    cfg: RunConfig,
    out_dir: Path,
    device: str | None = None,
    resume: bool = False,
    state_every: int = STATE_EVERY,
) -> Path:
    dev = torch.device(device) if device else get_device()
    run_dir = Path(out_dir) / cfg.name
    ck, stdir = run_dir / "ckpt", run_dir / "state"
    ck.mkdir(parents=True, exist_ok=True)
    stdir.mkdir(exist_ok=True)
    (run_dir / "config.json").write_text(json.dumps(cfg.to_dict(), indent=2))
    model, opt, sched, x, y, tr, te = _setup(cfg, dev)

    start = 0
    metrics_path = run_dir / "metrics.jsonl"
    if resume and (ck / "last.pt").exists():
        st = torch.load(ck / "last.pt", map_location=dev)
        model.load_state_dict(st["model"])
        opt.load_state_dict(st["opt"])
        sched.load_state_dict(st["sched"])
        start = st["step"]
        kept = [
            l
            for l in metrics_path.read_text().splitlines()
            if json.loads(l)["step"] <= start
        ]
        metrics_path.write_text("".join(l + "\n" for l in kept))
    else:
        metrics_path.write_text("")

    save_at = checkpoint_steps(cfg.steps)
    xt, yt = x[tr], y[tr]
    t0 = time.time()
    with metrics_path.open("a") as mf:
        for step in range(start, cfg.steps + 1):
            if step > start or start == 0:
                if step % LOG_EVERY == 0:
                    mf.write(json.dumps(_metrics(model, x, y, tr, te, step)) + "\n")
                if step in save_at:
                    torch.save(_model_state(model), ck / f"step_{step:06d}.pt")
            if step % state_every == 0 or step == cfg.steps:
                full = _full_state(model, opt, sched, step)
                torch.save(full, ck / "last.pt")
                torch.save(full, stdir / f"step_{step:06d}.pt")
            if step == cfg.steps:
                break
            loss = _step(model, opt, sched, xt, yt)
            if step and step % 1000 == 0:
                mf.flush()
                print(
                    f"[{cfg.name}] step {step} loss {loss.item():.3e} {time.time() - t0:.0f}s",
                    flush=True,
                )
    return run_dir


def densify(
    run_dir: Path, lo: int, hi: int, every: int = 10, device: str | None = "cpu"
) -> list[int]:
    """Replay training from the nearest saved state <= lo and save model checkpoints every `every` steps in [lo, hi]."""
    run_dir = Path(run_dir)
    dev = torch.device(device) if device else get_device()
    cfg = RunConfig.from_dict(json.loads((run_dir / "config.json").read_text()))
    model, opt, sched, x, y, tr, te = _setup(cfg, dev)
    states = sorted(
        int(f.stem.split("_")[1]) for f in (run_dir / "state").glob("step_*.pt")
    )
    base = max(s for s in states if s <= lo)
    st = torch.load(run_dir / "state" / f"step_{base:06d}.pt", map_location=dev)
    model.load_state_dict(st["model"])
    opt.load_state_dict(st["opt"])
    sched.load_state_dict(st["sched"])
    xt, yt = x[tr], y[tr]
    added, dense = [], []
    for step in range(base, hi + 1):
        if step >= lo and step % every == 0:
            torch.save(_model_state(model), run_dir / "ckpt" / f"step_{step:06d}.pt")
            dense.append(json.dumps(_metrics(model, x, y, tr, te, step)))
            added.append(step)
        if step == hi:
            break
        _step(model, opt, sched, xt, yt)
    # CPU runs are not bitwise reproducible, so the replay's own metrics are kept for its window.
    (run_dir / "dense_metrics.jsonl").write_text("".join(l + "\n" for l in dense))
    return added


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wd", type=float, default=1.0)
    ap.add_argument("--frac", type=float, default=0.3)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--steps", type=int, default=40_000)
    ap.add_argument("--out", default="runs")
    ap.add_argument("--resume", action="store_true")
    ap.add_argument(
        "--device",
        default="cpu",
        help="cpu is faster than mps for this tiny model (measured: 23 vs 37 min / 40k steps on M1)",
    )
    a = ap.parse_args()
    train(
        RunConfig(wd=a.wd, frac=a.frac, seed=a.seed, steps=a.steps),
        Path(a.out),
        device=a.device,
        resume=a.resume,
    )


if __name__ == "__main__":
    main()
