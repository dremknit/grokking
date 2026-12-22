import torch


def get_device() -> torch.device:
    """MPS on Apple silicon when available, otherwise CPU."""
    return torch.device("mps" if torch.backends.mps.is_available() else "cpu")
