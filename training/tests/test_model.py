import torch
from torch import nn
from training.config import RunConfig
from training.model import Transformer

EXPECTED = {"W_E", "W_pos", "W_Q", "W_K", "W_V", "W_O", "W_in", "b_in", "W_out", "b_out", "W_U"}


def _model():
    torch.manual_seed(0)
    return Transformer(RunConfig())


def test_forward_shape():
    x = torch.tensor([[1, 2, 113], [5, 7, 113]])
    assert _model()(x).shape == (2, 113)


def test_param_names_and_no_layernorm():
    m = _model()
    assert {n for n, _ in m.named_parameters()} == EXPECTED
    assert not any(isinstance(mod, nn.LayerNorm) for mod in m.modules())
    assert m.W_E.shape == (114, 128) and m.W_U.shape == (128, 113)
    assert m.W_Q.shape == (4, 128, 32) and m.W_in.shape == (128, 512)


def test_cache_keys():
    x = torch.tensor([[1, 2, 113]])
    logits, cache = _model()(x, return_cache=True)
    assert set(cache) == {"mlp_pre", "mlp_post", "resid_mid"}
    assert cache["mlp_post"].shape == (1, 512) and cache["resid_mid"].shape == (1, 128)
    assert torch.all(cache["mlp_post"] >= 0)


def test_run_name():
    assert RunConfig(wd=0.3, frac=0.5, seed=2).name == "wd0.3_frac0.5_seed2"
