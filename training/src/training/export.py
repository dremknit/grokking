"""Export derived, quantized quantities for the site. No raw weights leave this module.

Layout: data/<run>/index.json + <section>.bin blobs (little-endian, 4-byte aligned offsets).
"""

import json
from pathlib import Path

import numpy as np
import torch

from .analysis.fourier import circle_dirs, embed_freq_norms, key_frequencies, project
from .analysis.neurons import pick_neurons
from .analysis.progress import excluded_loss, gini, logit_fit, restricted_loss
from .config import RunConfig
from .data import make_dataset
from .model import Transformer
from .report import load_metrics

PHASES_RULE = (
    "memorization ends at first step with train_acc>=0.99; circuit formation ends where the smoothed "
    "d log(restricted_loss)/d step is most negative; cleanup ends at the first step after the steepest "
    "fall of log(sq_weights) where its smoothed slope is above 10% of that minimum"
)
METRIC_FIELDS = [
    "step",
    "train_loss",
    "test_loss",
    "train_acc",
    "test_acc",
    "sq_weights",
]
PROGRESS_FIELDS = [
    "step",
    "restricted_loss",
    "restricted_loss_train",
    "excluded_loss",
    "gini_we",
    "gini_wl",
]


# ---------- pure helpers ----------
def select_checkpoints(
    steps: list[int], test_acc_by_step: dict[int, float], n: int = 250
) -> list[int]:
    steps = sorted(steps)
    arr = np.array(steps)
    half = n // 2
    targets = np.geomspace(max(1, steps[1] if len(steps) > 1 else 1), steps[-1], half)
    chosen = {steps[0], steps[-1]} | {
        int(arr[np.abs(arr - t).argmin()]) for t in targets
    }
    acc = np.array([test_acc_by_step[s] for s in steps])
    cum = np.concatenate([[0], np.cumsum(np.abs(np.diff(acc)) + 1e-9)])
    for q in np.linspace(0, cum[-1], n - len(chosen)):
        chosen.add(int(arr[np.searchsorted(cum, q).clip(0, len(arr) - 1)]))
    return sorted(chosen)[:n] if len(chosen) <= n else _trim(sorted(chosen), n)


def _trim(sel: list[int], n: int) -> list[int]:
    keep = np.unique(np.linspace(0, len(sel) - 1, n).round().astype(int))
    return [sel[i] for i in keep]


def quantize_u8(x: np.ndarray, lo, hi) -> tuple[np.ndarray, dict]:
    lo_a, hi_a = np.asarray(lo, float), np.asarray(hi, float)
    q = (
        np.round((np.asarray(x, float) - lo_a) / np.maximum(hi_a - lo_a, 1e-12) * 255)
        .clip(0, 255)
        .astype(np.uint8)
    )
    return q, {"lo": np.asarray(lo).tolist(), "hi": np.asarray(hi).tolist()}


def dequantize_u8(q: np.ndarray, meta: dict) -> np.ndarray:
    lo, hi = np.asarray(meta["lo"], float), np.asarray(meta["hi"], float)
    return lo + q.astype(float) / 255 * (hi - lo)


def merge_dense(rows: list[dict], dense: list[dict]) -> list[dict]:
    """Replace metric rows inside the densified window with the replay's own rows."""
    if not dense:
        return rows
    lo, hi = dense[0]["step"], dense[-1]["step"]
    by = {r["step"]: r for r in dense}
    return [by.get(r["step"], r) if lo <= r["step"] <= hi else r for r in rows]


def find_grok_step(rows: list[dict], thr: float = 0.95) -> int | None:
    ok = np.array([r["test_acc"] >= thr for r in rows])
    stays = np.flip(np.cumprod(np.flip(ok)))  # True where this and all later rows pass
    hit = np.flatnonzero(stays)
    return int(rows[hit[0]]["step"]) if len(hit) else None


def _smooth(x, w):
    w = max(1, min(w, len(x)))
    return np.convolve(x, np.ones(w) / w, mode="same")


def find_phases(
    rows: list[dict], progress: dict | None, grok_step: int | None
) -> dict | None:
    if grok_step is None or progress is None:
        return None
    s1 = next(r["step"] for r in rows if r["train_acc"] >= 0.99)
    ps, rl = (
        np.array(progress["step"], float),
        np.log(np.array(progress["restricted_loss"])),
    )
    m = ps > s1
    d = _smooth(np.gradient(rl[m], ps[m]), 5)
    s2 = int(ps[m][d.argmin()])
    ms = np.array([r["step"] for r in rows], float)
    lw = np.log(np.array([r["sq_weights"] for r in rows]))
    after = ms > s2
    dw = _smooth(np.gradient(lw[after], ms[after]), 50)
    i_min = dw.argmin()
    later = np.flatnonzero(dw[i_min:] > 0.1 * dw[i_min])
    s3 = int(ms[after][i_min + later[0]]) if len(later) else int(ms[-1])
    return {"memorization": [0, int(s1)], "circuit": [int(s1), s2], "cleanup": [s2, s3]}


# ---------- blob writer ----------
class Blobs:
    def __init__(self, out: Path):
        self.out, self.files, self.meta = out, {}, {}

    def add(self, name: str, file: str, arr: np.ndarray, **extra):
        buf = self.files.setdefault(file, bytearray())
        buf.extend(b"\0" * (-len(buf) % 4))
        arr = np.ascontiguousarray(arr)
        if arr.dtype.byteorder == ">":
            arr = arr.byteswap().view(arr.dtype.newbyteorder("<"))
        self.meta[name] = {
            "file": file,
            "offset": len(buf),
            "shape": list(arr.shape),
            "dtype": arr.dtype.name,
            **extra,
        }
        buf.extend(arr.tobytes())
        return self.meta[name]

    def write(self) -> dict[str, int]:
        sizes = {}
        for f, buf in self.files.items():
            (self.out / f).write_bytes(bytes(buf))
            sizes[f] = len(buf)
        return sizes


# ---------- export ----------
def _ckpt_steps(run_dir: Path) -> list[int]:
    return sorted(
        int(f.stem.split("_")[1]) for f in (run_dir / "ckpt").glob("step_*.pt")
    )


class _Probe:
    def __init__(self, run_dir: Path, cfg: RunConfig):
        self.run_dir, self.cfg = run_dir, cfg
        self.model = Transformer(cfg).eval()
        self.x, y, self.tr, self.te = make_dataset(cfg.p, cfg.frac, cfg.seed)
        self.y = y.numpy()

    def at(self, step: int):
        sd = torch.load(
            self.run_dir / "ckpt" / f"step_{step:06d}.pt", map_location="cpu"
        )
        self.model.load_state_dict(sd)
        with torch.no_grad():
            logits, cache = self.model(self.x, return_cache=True)
        W = {k: v.double().numpy() for k, v in sd.items()}
        return logits.double().numpy(), cache["mlp_post"].double().numpy(), W


def _softmax_correct(logits, y):
    z = logits - logits.max(1, keepdims=True)
    pr = np.exp(z) / np.exp(z).sum(1, keepdims=True)
    return pr[np.arange(len(y)), y]


def export_run(
    run_dir: Path,
    out_root: Path,
    full: bool = True,
    n_ckpt: int = 250,
    n_neuron_steps: int = 40,
    n_neurons: int = 10,
    n_light: int = 30,
) -> dict[str, int]:
    run_dir = Path(run_dir)
    cfg = RunConfig.from_dict(json.loads((run_dir / "config.json").read_text()))
    p = cfg.p
    out = Path(out_root) / cfg.name
    out.mkdir(parents=True, exist_ok=True)
    for f in out.iterdir():
        f.unlink()
    rows = load_metrics(run_dir)
    dense_path = run_dir / "dense_metrics.jsonl"
    if dense_path.exists():
        rows = merge_dense(
            rows,
            [json.loads(l) for l in dense_path.read_text().splitlines() if l.strip()],
        )
    mstep = np.array([r["step"] for r in rows], float)
    macc = np.array([r["test_acc"] for r in rows])
    ck = _ckpt_steps(run_dir)
    acc_by = {s: float(np.interp(s, mstep, macc)) for s in ck}
    probe = _Probe(run_dir, cfg)
    blobs = Blobs(out)
    mask = np.zeros(p * p, np.uint8)
    mask[probe.tr.numpy()] = 1

    marr = np.array([[r[f] for f in METRIC_FIELDS] for r in rows], "<f4")
    mmeta = blobs.add("_metrics", "metrics.bin", marr)
    grok = find_grok_step(rows)
    idx = {
        "run": cfg.name,
        "p": p,
        "config": cfg.to_dict(),
        "grok_step": grok,
        "phases": None,
        "phases_rule": PHASES_RULE,
        "key_freqs": [],
        "key_freqs_fallback": False,
        "key_freq_table": [],
        "alpha": {},
        "fve": None,
        "steps": [],
        "metrics": {
            "file": "metrics.bin",
            "offset": mmeta["offset"],
            "rows": len(rows),
            "fields": METRIC_FIELDS,
            "dtype": "float32",
        },
        "progress": None,
        "blobs": {},
    }

    if not full:
        sel = select_checkpoints(ck, acc_by, n=n_light)
        preds = np.stack([probe.at(s)[0].argmax(1).reshape(p, p) for s in sel]).astype(
            np.uint8
        )
        idx["steps"] = sel
        blobs.add("hero_pred", "hero.bin", preds)
        blobs.add("train_mask", "hero.bin", mask.reshape(p, p))
    else:
        logits_f, post_f, W_f = probe.at(ck[-1])
        keys, table = key_frequencies(logits_f, p)
        if not keys:
            keys, idx["key_freqs_fallback"] = (
                sorted(k for k, _ in sorted(table, key=lambda t: -t[1])[:3]),
                True,
            )
        alpha, fve = logit_fit(logits_f, p, keys)
        idx.update(
            key_freqs=keys,
            key_freq_table=[[k, round(f, 6)] for k, f in table],
            alpha={str(k): v for k, v in alpha.items()},
            fve=fve,
        )
        WE_f = W_f["W_E"][:p]
        dirs = {k: circle_dirs(WE_f, k, p) for k in keys}
        scale = {k: float(np.hypot(*project(WE_f, dirs[k]).T).mean()) for k in keys}
        all_idx, tr_idx = np.arange(p * p), probe.tr.numpy()

        prog = []
        cache = {}
        sel = set(select_checkpoints(ck, acc_by, n=n_ckpt))
        for s in ck:
            logits, post, W = probe.at(s)
            WL = W["W_out"] @ W["W_U"]  # [d_mlp, p]
            prog.append(
                [
                    s,
                    restricted_loss(logits, probe.y, keys, all_idx, p),
                    restricted_loss(logits, probe.y, keys, tr_idx, p),
                    excluded_loss(logits, probe.y, keys, tr_idx, p),
                    gini(embed_freq_norms(W["W_E"][:p])[1:]),
                    gini(embed_freq_norms(WL.T)[1:]),
                ]
            )
            if s in sel:
                cache[s] = (
                    logits.argmax(1).reshape(p, p).astype(np.uint8),
                    _softmax_correct(logits, probe.y).reshape(p, p),
                    embed_freq_norms(W["W_E"][:p]),
                    np.stack([project(W["W_E"][:p], dirs[k]) / scale[k] for k in keys])
                    if keys
                    else np.zeros((0, p, 2)),
                    post,
                )
        sel = sorted(sel)
        idx["steps"] = sel
        parr = np.array(prog, "<f4")
        pmeta = blobs.add("_progress", "metrics.bin", parr)
        idx["progress"] = {
            "file": "metrics.bin",
            "offset": pmeta["offset"],
            "rows": len(prog),
            "fields": PROGRESS_FIELDS,
            "dtype": "float32",
        }
        idx["phases"] = find_phases(
            rows, {"step": parr[:, 0], "restricted_loss": parr[:, 1]}, grok
        )

        blobs.add("hero_pred", "hero.bin", np.stack([cache[s][0] for s in sel]))
        pc, pcm = quantize_u8(np.stack([cache[s][1] for s in sel]), 0.0, 1.0)
        blobs.add("hero_pc", "hero.bin", pc, **pcm)
        blobs.add("train_mask", "hero.bin", mask.reshape(p, p))
        blobs.add(
            "freq_norms",
            "embed.bin",
            np.stack([cache[s][2] for s in sel]).astype("<f2"),
        )
        blobs.add(
            "circles", "embed.bin", np.stack([cache[s][3] for s in sel]).astype("<f2")
        )

        ids, dom = pick_neurons(post_f, p, keys, n=min(n_neurons, post_f.shape[1]))
        nsteps = [
            sel[i]
            for i in np.unique(
                np.linspace(0, len(sel) - 1, n_neuron_steps).round().astype(int)
            )
        ]
        acts = np.stack(
            [cache[s][4][:, ids].T.reshape(len(ids), p, p) for s in nsteps]
        )  # [Tn, N, p, p]
        hi = acts.max(axis=(0, 2, 3))
        q, qm = quantize_u8(acts, 0.0, hi[None, :, None, None])
        blobs.add(
            "neurons",
            "neurons.bin",
            q,
            lo=[0.0] * len(ids),
            hi=hi.tolist(),
            steps=nsteps,
            ids=ids,
            dominant=[dom[i] for i in ids],
        )

    idx["blobs"] = {k: v for k, v in blobs.meta.items() if not k.startswith("_")}
    sizes = blobs.write()
    (out / "index.json").write_text(json.dumps(idx, indent=1))
    sizes["index.json"] = (out / "index.json").stat().st_size
    return sizes


def write_fixture(dest: Path) -> None:
    """Small real export (p=13, 300 steps) + a JSON sidecar of expected decoded values, for the site's loader tests."""
    import tempfile

    from .train import train

    dest = Path(dest)
    with tempfile.TemporaryDirectory() as tmp:
        run_dir = train(
            RunConfig(p=13, d_model=32, n_heads=4, d_mlp=64, frac=0.5, steps=300),
            Path(tmp),
            device="cpu",
        )
        export_run(run_dir, dest, full=True, n_ckpt=40, n_neuron_steps=10, n_neurons=6)
    out = dest / run_dir.name
    idx = json.loads((out / "index.json").read_text())

    def blob(name):
        b = idx["blobs"][name]
        return np.fromfile(
            out / b["file"],
            np.dtype(b["dtype"]).newbyteorder("<"),
            count=int(np.prod(b["shape"])),
            offset=b["offset"],
        )

    m = idx["metrics"]
    met = np.fromfile(
        out / m["file"], "<f4", count=m["rows"] * len(m["fields"]), offset=m["offset"]
    )
    (dest / "expected.json").write_text(
        json.dumps(
            {
                "run": run_dir.name,
                "hero_pred_head": blob("hero_pred")[:20].tolist(),
                "freq_norms_head": [float(v) for v in blob("freq_norms")[:8]],
                "metrics_row0": [float(v) for v in met[: len(m["fields"])]],
                "metrics_last": [float(v) for v in met[-len(m["fields"]) :]],
            },
            indent=1,
        )
    )


if __name__ == "__main__":
    import sys

    if sys.argv[1:2] == ["--fixture"]:
        write_fixture(Path(sys.argv[2]))
