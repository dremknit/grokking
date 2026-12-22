import torch
from torch import Tensor


def make_dataset(
    p: int, frac: float, seed: int
) -> tuple[Tensor, Tensor, Tensor, Tensor]:
    """All p*p pairs. Row index a*p + b, tokens [a, b, p] where p is '='; label (a+b) mod p."""
    a = torch.arange(p).repeat_interleave(p)
    b = torch.arange(p).repeat(p)
    inputs = torch.stack([a, b, torch.full_like(a, p)], dim=1)
    labels = (a + b) % p
    perm = torch.randperm(p * p, generator=torch.Generator().manual_seed(seed))
    n_train = round(frac * p * p)
    return inputs, labels, perm[:n_train].sort().values, perm[n_train:].sort().values
