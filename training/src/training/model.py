import math

import torch
from torch import Tensor, nn

from .config import RunConfig


class Transformer(nn.Module):
    """1-layer, attention-only + ReLU MLP, no LayerNorm, untied embed/unembed (Nanda et al. 2023, App. A)."""

    def __init__(self, cfg: RunConfig):
        super().__init__()
        d, h, dh, m, p = cfg.d_model, cfg.n_heads, cfg.d_head, cfg.d_mlp, cfg.p
        std = 1 / math.sqrt(d)
        P = lambda *s: nn.Parameter(torch.randn(*s) * std)
        self.W_E = P(p + 1, d)
        self.W_pos = P(3, d)
        self.W_Q, self.W_K, self.W_V = P(h, d, dh), P(h, d, dh), P(h, d, dh)
        self.W_O = P(h, dh, d)
        self.W_in = P(d, m)
        self.b_in = nn.Parameter(torch.zeros(m))
        self.W_out = P(m, d)
        self.b_out = nn.Parameter(torch.zeros(d))
        self.W_U = P(d, p)
        self.register_buffer(
            "mask", torch.tril(torch.ones(3, 3, dtype=torch.bool)), persistent=False
        )

    def forward(self, x: Tensor, return_cache: bool = False):
        resid = self.W_E[x] + self.W_pos  # [N,3,d]
        q = torch.einsum("npd,hde->nhpe", resid, self.W_Q)
        k = torch.einsum("npd,hde->nhpe", resid, self.W_K)
        v = torch.einsum("npd,hde->nhpe", resid, self.W_V)
        scores = (q @ k.transpose(-1, -2)) / math.sqrt(q.shape[-1])
        attn = scores.masked_fill(~self.mask, float("-inf")).softmax(-1)
        z = attn @ v  # [N,h,3,dh]
        resid = resid + torch.einsum("nhpe,hed->npd", z, self.W_O)
        mid = resid[:, -1]  # read at '='
        pre = mid @ self.W_in + self.b_in
        post = torch.relu(pre)
        final = mid + post @ self.W_out + self.b_out
        logits = final @ self.W_U
        if return_cache:
            return logits, {"mlp_pre": pre, "mlp_post": post, "resid_mid": mid}
        return logits
