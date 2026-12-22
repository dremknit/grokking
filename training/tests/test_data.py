import torch
from training.data import make_dataset

P = 113


def test_split_sizes():
    x, y, tr, te = make_dataset(P, 0.3, 0)
    assert len(tr) == round(0.3 * P**2)
    assert len(set(tr.tolist()) & set(te.tolist())) == 0
    assert sorted(tr.tolist() + te.tolist()) == list(range(P**2))


def test_split_deterministic():
    _, _, tr1, _ = make_dataset(P, 0.3, 0)
    _, _, tr2, _ = make_dataset(P, 0.3, 0)
    _, _, tr3, _ = make_dataset(P, 0.3, 1)
    assert torch.equal(tr1, tr2)
    assert not torch.equal(tr1, tr3)


def test_labels_and_tokens():
    x, y, _, _ = make_dataset(P, 0.3, 0)
    g = torch.Generator().manual_seed(1)
    for i in torch.randint(0, P * P, (100,), generator=g).tolist():
        a, b = divmod(i, P)
        assert x[i].tolist() == [a, b, P]
        assert y[i].item() == (a + b) % P
