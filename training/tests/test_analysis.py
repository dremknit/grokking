import math
import numpy as np
from training.analysis.fourier import fourier_basis, embed_freq_norms, key_frequencies, circle_dirs, project
from training.analysis.progress import restricted_loss, excluded_loss, gini, logit_fit
from training.analysis.neurons import pick_neurons

P = 17
rng = np.random.default_rng(0)


def planted_logits(keys, p=P, scale=8.0):
    a, b, c = np.meshgrid(np.arange(p), np.arange(p), np.arange(p), indexing="ij")
    L = sum(scale * np.cos(2 * np.pi * k * (a + b - c) / p) for k in keys)
    return L.reshape(p * p, p)


def labels(p=P):
    a, b = np.divmod(np.arange(p * p), p)
    return (a + b) % p


def test_basis_orthonormal():
    B = fourier_basis(P)
    assert np.allclose(B @ B.T, np.eye(P), atol=1e-10)


def test_freq_norms_recover_planted():
    a = np.arange(P)[:, None]
    u, w, v, z = rng.normal(size=(4, 1, 16))
    WE = np.cos(2 * np.pi * 3 * a / P) * u + np.sin(2 * np.pi * 7 * a / P) * w
    n = embed_freq_norms(WE)
    assert n.shape == ((P - 1) // 2 + 1,)
    assert set(np.argsort(n)[-2:].tolist()) == {3, 7}


def test_key_frequencies_planted():
    L = planted_logits([2, 5]) + rng.normal(scale=0.01, size=(P * P, P))
    keys, table = key_frequencies(L, P)
    assert keys == [2, 5]
    assert len(table) == (P - 1) // 2


def test_restricted_loss_identity():
    L, y = planted_logits([2, 5]), labels()
    idx = np.arange(P * P)
    full = -np.mean(L[idx, y] - np.log(np.exp(L).sum(1)))
    assert math.isclose(restricted_loss(L, y, [2, 5], idx, P), full, rel_tol=1e-4)


def test_excluded_loss_uniform():
    L, y = planted_logits([2, 5]), labels()
    assert abs(excluded_loss(L, y, [2, 5], np.arange(P * P), P) - math.log(P)) < 1e-3


def test_gini_bounds():
    assert math.isclose(gini(np.eye(10)[0]), 1 - 1 / 10, rel_tol=1e-9)
    assert abs(gini(np.ones(10))) < 1e-12


def test_circle_projection_radius():
    a = np.arange(P)[:, None]
    q, _ = np.linalg.qr(rng.normal(size=(16, 2)))
    WE = 3 * (np.cos(2 * np.pi * 4 * a / P) * q[:, 0] + np.sin(2 * np.pi * 4 * a / P) * q[:, 1])
    xy = project(WE, circle_dirs(WE, 4, P))
    r = np.hypot(xy[:, 0], xy[:, 1])
    assert r.std() < 1e-3 * r.mean()


def test_logit_fit_recovers_alpha():
    L = planted_logits([2], scale=3.0) + planted_logits([5], scale=1.5)
    alpha, fve = logit_fit(L, P, [2, 5])
    assert abs(alpha[2] - 3.0) < 1e-6 and abs(alpha[5] - 1.5) < 1e-6 and fve > 0.999


def test_pick_neurons_prefers_periodic():
    a, b = np.divmod(np.arange(P * P), P)
    clean = [np.maximum(0, np.cos(2 * np.pi * k * (a + b) / P)) for k in (2, 5)]
    noise = [np.abs(rng.normal(size=P * P)) for _ in range(6)]
    acts = np.stack(noise[:3] + clean + noise[3:], axis=1)   # clean at columns 3, 4
    ids, dom = pick_neurons(acts, P, [2, 5], n=2)
    assert sorted(ids) == [3, 4] and {dom[i] for i in ids} == {2, 5}
