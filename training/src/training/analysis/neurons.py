"""Choose representative MLP neurons: those whose activation over the (a,b) grid is best explained by one key frequency."""
import numpy as np
from .fourier import fourier_basis


def neuron_freq_fractions(acts: np.ndarray, p: int, keys: list[int]) -> np.ndarray:
    """acts [p*p, n]. Returns [n, len(keys)]: fraction of non-constant 2D-DFT power in each key frequency's cluster."""
    B = fourier_basis(p)
    A = acts.T.reshape(-1, p, p)
    F2 = np.einsum("ia,jb,nab->nij", B, B, A, optimize=True) ** 2
    F2[:, 0, 0] = 0
    total = F2.sum((1, 2)) + 1e-12
    out = []
    for k in keys:
        idx = [0, 2 * k - 1, 2 * k]
        out.append(F2[:, idx][:, :, idx].sum((1, 2)) / total)
    return np.stack(out, 1)


def pick_neurons(acts: np.ndarray, p: int, keys: list[int], n: int = 10) -> tuple[list[int], dict[int, int]]:
    frac = neuron_freq_fractions(acts, p, keys)
    best, dom = frac.max(1), np.array(keys)[frac.argmax(1)]
    order = list(np.argsort(-best))
    chosen = []
    for k in keys:  # at least one per key frequency where possible
        cand = [i for i in order if dom[i] == k and i not in chosen]
        if cand and len(chosen) < n:
            chosen.append(int(cand[0]))
    for i in order:
        if len(chosen) >= n:
            break
        if int(i) not in chosen:
            chosen.append(int(i))
    return chosen, {int(i): int(dom[i]) for i in chosen}
