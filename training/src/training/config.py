from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class RunConfig:
    """Experiment config. Values marked 'paper' follow Nanda et al. (2023), Sec. 3 / App. A.

    betas: from the user's spec (not stated in the paper).
    warmup: ours (not in the paper).
    init: ours -- every weight matrix ~ N(0, 1/d_model), biases zero.
    """

    p: int = 113  # paper
    d_model: int = 128  # paper
    n_heads: int = 4  # paper
    d_mlp: int = 512  # paper
    frac: float = 0.3  # paper
    lr: float = 1e-3  # paper
    wd: float = 1.0  # paper
    betas: tuple = (0.9, 0.98)
    steps: int = 40_000  # paper (40k full-batch epochs)
    warmup: int = 10
    seed: int = 0

    @property
    def d_head(self) -> int:
        return self.d_model // self.n_heads

    @property
    def name(self) -> str:
        return f"wd{self.wd}_frac{self.frac}_seed{self.seed}"

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> "RunConfig":
        d = dict(d)
        d["betas"] = tuple(d["betas"])
        return cls(**d)
