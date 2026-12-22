"""Fourier analysis over Z_p. Basis rows: [const, cos1, sin1, cos2, sin2, ...], orthonormal."""
import numpy as np


def fourier_basis(p: int) -> np.ndarray:
    x = np.arange(p)
    rows = [np.ones(p) / np.sqrt(p)]
    for k in range(1, (p - 1) // 2 + 1):
        rows.append(np.cos(2 * np.pi * k * x / p) * np.sqrt(2 / p))
        rows.append(np.sin(2 * np.pi * k * x / p) * np.sqrt(2 / p))
    return np.stack(rows)


def embed_freq_norms(WE: np.ndarray) -> np.ndarray:
    """WE: [p, d] token embeddings (no '=' row). Returns norm per frequency, index 0 = constant."""
    p = WE.shape[0]
    F = fourier_basis(p) @ WE
    sq = (F ** 2).sum(1)
    return np.sqrt(np.concatenate([[sq[0]], sq[1::2] + sq[2::2]]))


def _wave_dirs(p: int, k: int) -> tuple[np.ndarray, np.ndarray]:
    a, b = np.divmod(np.arange(p * p), p)
    return np.cos(2 * np.pi * k * (a + b) / p), np.sin(2 * np.pi * k * (a + b) / p)


def key_frequencies(logits: np.ndarray, p: int, threshold: float = 0.01) -> tuple[list[int], list[tuple[int, float]]]:
    """Fraction of centred logit variance along cos/sin(w_k(a+b)) for each k; keys are those >= threshold."""
    L = logits - logits.mean(0, keepdims=True)
    total = (L ** 2).sum()
    table = []
    for k in range(1, (p - 1) // 2 + 1):
        c, s = _wave_dirs(p, k)
        energy = ((c @ L) ** 2).sum() / (c @ c) + ((s @ L) ** 2).sum() / (s @ s)
        table.append((k, float(energy / total)))
    keys = sorted(k for k, f in table if f >= threshold)
    return keys, table


def circle_dirs(WE: np.ndarray, k: int, p: int) -> np.ndarray:
    """Unit directions in embedding space carrying cos(w_k a) and sin(w_k a): [d, 2]."""
    B = fourier_basis(p)
    v = np.stack([B[2 * k - 1] @ WE, B[2 * k] @ WE], axis=1)
    return v / np.linalg.norm(v, axis=0, keepdims=True)


def project(WE: np.ndarray, dirs: np.ndarray) -> np.ndarray:
    return WE @ dirs
