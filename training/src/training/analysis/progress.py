"""Progress measures (Nanda et al. 2023, Sec. 5.1)."""
import numpy as np
from .fourier import fourier_basis


def _ce(L: np.ndarray, y: np.ndarray) -> float:
    L = L - L.max(1, keepdims=True)
    return float(-np.mean(L[np.arange(len(y)), y] - np.log(np.exp(L).sum(1))))


def _key_mask(p: int, keys: list[int]) -> np.ndarray:
    """2D-DFT mask over (a, b) of the 4 terms per key frequency (cc, cs, sc, ss) that span cos/sin(w_k(a+b))."""
    M = np.zeros((p, p), bool)
    for k in keys:
        for i in (2 * k - 1, 2 * k):
            for j in (2 * k - 1, 2 * k):
                M[i, j] = True
    return M


def _filtered(logits, p, keep):
    B = fourier_basis(p)
    L = logits.reshape(p, p, p)
    F = np.einsum("ia,jb,abc->ijc", B, B, L, optimize=True)
    return np.einsum("ia,jb,ijc->abc", B, B, F * keep[:, :, None], optimize=True).reshape(p * p, p)


def restricted_loss(logits, labels, keys, idx, p) -> float:
    keep = _key_mask(p, keys)
    keep[0, 0] = True
    return _ce(_filtered(logits, p, keep)[idx], labels[idx])


def excluded_loss(logits, labels, keys, idx, p) -> float:
    return _ce(_filtered(logits, p, ~_key_mask(p, keys))[idx], labels[idx])


def gini(x: np.ndarray) -> float:
    x = np.sort(np.abs(np.asarray(x, float).ravel()))
    n = len(x)
    return float(((2 * np.arange(1, n + 1) - n - 1) * x).sum() / (n * x.sum()))


def logit_fit(logits: np.ndarray, p: int, keys: list[int]) -> tuple[dict[int, float], float]:
    """Least-squares fit of centred logits to sum_k alpha_k cos(w_k(a+b-c)). Returns (alpha, fraction of variance explained)."""
    a, b = np.divmod(np.arange(p * p), p)
    c = np.arange(p)
    X = np.stack([np.cos(2 * np.pi * k * (a[:, None] + b[:, None] - c[None]) / p).ravel() for k in keys], 1)
    L = (logits - logits.mean(1, keepdims=True)).ravel()
    coef, *_ = np.linalg.lstsq(X, L, rcond=None)
    fve = 1 - ((L - X @ coef) ** 2).sum() / (L ** 2).sum()
    return {k: float(v) for k, v in zip(keys, coef)}, float(fve)
