# Grokking

Train a tiny transformer to add two numbers mod 113. It memorizes its training set in 140 steps, then
looks stuck for thousands more. Then, at step 6,780, it can suddenly do the whole table.

That late jump is *grokking*. This repo reproduces it (following [Nanda et al. 2023](https://arxiv.org/abs/2301.05217)),
opens the network up to see what it learned, and turns the run into an interactive article.

![The addition table mod 113 as the network predicts it over training](docs/hero.gif)

*Each cell is one pair (a, b), coloured by the network's answer. Noise while it memorizes, clean diagonal
bands once it groks.*

## Experiment

**Task:** Given `a b =`, predict (a + b) mod 113. There are 12,769 possible pairs. Train on a random 30%,
test on the rest.

**Model:** One transformer layer: 4 heads, width 128, 512 ReLU neurons, no LayerNorm. Small enough to
take apart afterwards.

**Training:** Full-batch AdamW, lr 1e-3, weight decay 1.0, 40,000 steps. Every step sees all the training
data, so there is no batch noise to blame the jump on.

**Sweep:** Eight runs, changing weight decay, training fraction and seed. A run has grokked once test
accuracy reaches 95% and stays there.

| Weight decay | Train data | Seed | Memorizes (train ≥ 99%) | Groks | Final test acc |
|---|---|---|---|---|---|
| **1.0** | **30%** | **0 (main run)** | **140** | **6,780** | **100%** |
| 1.0 | 30% | 1 | 140 | 4,090 | 100% |
| 1.0 | 30% | 2 | 140 | 9,140 | 100% |
| 1.0 | 50% | 0 | 150 | 530 | 100% |
| 0.3 | 30% | 0 | 130 | 26,460 | 100% |
| 0.3 | 50% | 0 | 140 | 1,630 | 100% |
| 0 | 30% | 0 | 130 | never | 3.0% |
| 0 | 50% | 0 | 140 | never | 53.2% |

Less weight decay means a longer wait, and with none it never groks in 40,000 steps. More data shortens
the wait. The seed moves the timing, but the jump still happens.

## Observation

Test accuracy only says *when* it groks. To see *how*, we save checkpoints through training and read them
in the Fourier basis, where numbers mod 113 become waves.

1. **Find the frequencies that matter.** Keep any frequency carrying at least 1% of the final logit
   variance. The main run uses three: k = 1, 8 and 21.
2. **Check the algorithm.** At those frequencies the embeddings sit on circles, like hours on a clock. The
   network adds by rotating, then scores every candidate answer c with

   logit(c) ≈ Σₖ αₖ cos(2πk(a + b − c) / 113)

   The waves all peak together only at the right answer. This formula explains 95.2% of the variance in
   the final logits.
3. **Track it during training**, using two losses from the paper:
   - *Restricted loss* keeps only the key frequencies: how good is the algorithm alone?
   - *Excluded loss* removes them: how good is memory alone?

Restricted loss drops below 0.1 at step 5,910, while test loss is still 6.0. So the algorithm is there
before test accuracy shows it. The plateau has three phases behind it: the network **memorizes**, **builds
the circuit** next to the lookup table, then **cleans up** as weight decay removes what it no longer needs.

![Train, test, restricted and excluded loss across the three phases](docs/design/phases-preview.png)

## Visualisation

The article in `site/` walks through the main run, one figure per idea:

| Figure | What it shows |
|---|---|
| 1. The table that learns | The full answer table over training, driven by scroll. Hue is the answer, brightness is confidence in the correct one. |
| 2. Clock | Drag a and b to see why modular addition is rotation. |
| 3. Memorization | Accuracy and loss curves. Nothing in the training loss hints at the jump. |
| 4. The plateau | Accuracy is flat while the weights shrink. Switch weight decay between 1.0, 0.3 and 0. |
| 5. Embedding | The spectrum collapses to three frequencies as the 113 numbers move from a cloud onto circles. |
| 6. Neurons | Nine MLP neurons going from noise to regular wave patterns. |
| 7. The algorithm | Pick a, b and a candidate c. The clocks line up and the waves peak only at the right answer. |
| 8. Three phases | Restricted and excluded loss, with each phase shaded. |
| 9. Robustness | Three seeds, plus one run with 50% training data, side by side. |

![Embedding spectrum, and the numbers 0 to 112 arranged on a circle](docs/design/embed-preview.png)

Figures 1, 3, 4, 5, 6 and 8 share one training clock. Scrub one and the rest follow, so you are always
looking at the same moment from different angles.

The figures play back real checkpoints, exported to `data/`, with smoothing between frames. Two things to
know when reading them: Figure 7 draws the fitted formula, not raw logits, and Figure 6 scales each neuron
to its own maximum, so compare shapes, not strength.

## To Run This Locally

The exported data is included, so the site works without training anything:

```sh
cd site
npm ci
npm run dev
```

To redo the experiment from the repo root (needs [uv](https://docs.astral.sh/uv/)):

```sh
uv run --project training python -m training.regenerate   # --force retrains from scratch
```

This trains all eight runs and rebuilds `data/`. It takes about three hours on an M1 CPU. Grok steps can
shift slightly between retrains, and the article's result numbers update from the new data at build time.

## Caveats

The weight decay and data comparisons use one seed per setting; only the main setting has three. The
frequencies also vary by run: the paper's network used five, ours uses three.

## References

- Power et al., [Grokking: Generalization Beyond Overfitting on Small Algorithmic Datasets](https://arxiv.org/abs/2201.02177), 2022
- Nanda et al., [Progress measures for grokking via mechanistic interpretability](https://arxiv.org/abs/2301.05217), ICLR 2023
- Loshchilov & Hutter, [Decoupled Weight Decay Regularization](https://arxiv.org/abs/1711.05101), ICLR 2019

---

> DISCLOSURE: Some parts are built with AI assistance.
