"""The networks: one chooses actions, one judges states."""

import math
from enum import StrEnum

import torch
from torch import Tensor, nn

CLIP = 8.0
"""Scaled inputs are cut off here, so that a rare value cannot dominate."""


class Bounds(StrEnum):
    """How an unbounded sample becomes an action between -1 and 1."""

    CLIP = "clip"
    TANH = "tanh"


class Scaler(nn.Module):
    """Shifts and scales inputs to mean 0 and deviation 1.

    The statistics are buffers: they are saved and exported with the network, and no gradient
    changes them.
    """

    mean: Tensor
    variance: Tensor
    count: Tensor

    def __init__(self, size: int) -> None:
        super().__init__()
        self.register_buffer("mean", torch.zeros(size, dtype=torch.float64))
        self.register_buffer("variance", torch.ones(size, dtype=torch.float64))
        self.register_buffer("count", torch.zeros((), dtype=torch.float64))

    def include(self, batch: Tensor) -> None:
        """Add observations to the statistics."""
        batch = batch.double()
        size = len(batch)
        total = self.count + size
        mean = batch.mean(dim=0)
        delta = mean - self.mean
        squares = (
            self.variance * self.count
            + batch.var(dim=0, correction=0) * size
            + delta.square() * self.count * size / total
        )
        self.mean += delta * size / total
        self.variance.copy_(squares / total)
        self.count.copy_(total)

    def forward(self, observation: Tensor) -> Tensor:
        scale = (self.variance + 1e-8).rsqrt().float()
        return ((observation - self.mean.float()) * scale).clamp(-CLIP, CLIP)


def _network(inputs: int, hidden: int, outputs: int, last_gain: float) -> nn.Sequential:
    layers = [nn.Linear(inputs, hidden), nn.Linear(hidden, hidden), nn.Linear(hidden, outputs)]
    for layer, gain in zip(layers, (math.sqrt(2.0), math.sqrt(2.0), last_gain), strict=True):
        nn.init.orthogonal_(layer.weight, gain)
        nn.init.zeros_(layer.bias)
    return nn.Sequential(layers[0], nn.Tanh(), layers[1], nn.Tanh(), layers[2])


class Policy(nn.Module):
    """A Gaussian over actions with a mean that depends on the observation.

    The spread is one learned number per action. Samples stay unbounded inside the learning code;
    `bounded` turns them into actions.
    """

    def __init__(self, inputs: int, actions: int, hidden: int, critic: int, bounds: Bounds) -> None:
        super().__init__()
        self.bounds = bounds
        self.scaler = Scaler(inputs)
        self.actor = _network(inputs, hidden, actions, 0.01)
        self.critic = _network(inputs, critic, 1, 1.0)
        self.log_spread = nn.Parameter(torch.full((actions,), -0.7))

    def forward(self, observation: Tensor) -> Tensor:
        """The action without randomness. This is what is exported."""
        return self.bounded(self.actor(self.scaler(observation)))

    def value(self, observation: Tensor) -> Tensor:
        judged: Tensor = self.critic(self.scaler(observation))
        return judged.squeeze(-1)

    def mean(self, observation: Tensor) -> Tensor:
        mean: Tensor = self.actor(self.scaler(observation))
        return mean

    def bounded(self, sample: Tensor) -> Tensor:
        return sample.tanh() if self.bounds is Bounds.TANH else sample.clamp(-1.0, 1.0)

    def log_density(self, mean: Tensor, sample: Tensor) -> Tensor:
        """Logarithm of the density of the action that belongs to an unbounded sample.

        For `TANH` the density changes with the slope of tanh. For `CLIP` the density of the
        sample itself is used; clipping then belongs to the world.
        """
        spread = self.log_spread.exp()
        density = (
            -0.5 * ((sample - mean) / spread).square()
            - self.log_spread
            - 0.5 * math.log(2.0 * math.pi)
        ).sum(dim=-1)
        if self.bounds is Bounds.TANH:
            # log(1 - tanh²x), written so that it stays finite for large x.
            slope = 2.0 * (math.log(2.0) - sample - nn.functional.softplus(-2.0 * sample))
            density = density - slope.sum(dim=-1)
        return density

    def entropy(self) -> Tensor:
        """Entropy of the unbounded Gaussian."""
        return (self.log_spread + 0.5 * math.log(2.0 * math.pi * math.e)).sum()
