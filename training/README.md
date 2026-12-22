# training

The experiment behind the article: a reproduction of Nanda et al. (2023) on (a + b) mod 113. It is a
uv project; run everything with `uv run`.

| Module | What it does |
|---|---|
| `config.py` | `RunConfig`, the hyperparameters. Values from the paper are marked; ours are documented |
| `data.py` | all 113² pairs, tokens `a b =`, a seeded 30/70 train/test split |
| `model.py` | the 1-layer transformer (4 heads, d = 128, ReLU MLP 512, no LayerNorm) |
| `train.py` | full-batch AdamW with dense checkpoints; `densify` replays a window at 10-step resolution |
| `sweep.py` | the 8 runs: weight decay {1, 0.3, 0} × train fraction {0.3, 0.5}, plus seeds 1 and 2 |
| `analysis/` | Fourier basis, key frequencies, circle projections, restricted/excluded loss, Gini, logit fit, neuron choice |
| `export.py` | picks about 250 checkpoints (denser where test accuracy moves) and writes quantized blobs plus `index.json` to `/data` |
| `regenerate.py` | the one command: train → densify → export → manifest → size check (15 MB budget) |
| `report.py` | `reports/<run>.png`, the train/test curves of each run |

```sh
uv run --project training python -m training.regenerate    # everything (about 3 h on CPU)
cd training && uv run python -m training.train --wd 1.0 --frac 0.3 --seed 0   # one run, into training/runs/
cd training && uv run pytest -q                            # 38 tests
```

Checkpoints go to `training/runs/`, which is gitignored (about 0.9 MB each). The full write-up is in
[../project.md](../project.md).
