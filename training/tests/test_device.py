import torch
from training.device import get_device


def test_get_device_prefers_mps():
    expected = "mps" if torch.backends.mps.is_available() else "cpu"
    assert get_device().type == expected


def test_mps_matmul_runs():
    torch.manual_seed(0)
    a, b = torch.randn(64, 64), torch.randn(64, 64)
    d = get_device()
    out = (a.to(d) @ b.to(d)).cpu()
    assert torch.allclose(out, a @ b, atol=1e-4)
