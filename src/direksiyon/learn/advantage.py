"""Generalised advantage estimation."""

import torch
from torch import Tensor


def advantages(
    rewards: Tensor,
    values: Tensor,
    next_values: Tensor,
    failed: Tensor,
    ended: Tensor,
    discount: float,
    trace: float,
) -> Tensor:
    """Estimate how much better each action was than expected.

    All tensors have the shape (steps, worlds). `next_values` holds the value of the state that
    each action reached, before any restart. `failed` marks actions after which nothing follows,
    `ended` marks the last action of every episode for whatever reason.

    The error of one step is `reward + discount * V(next) - V(state)`. The estimate adds the
    errors of the following steps, each weighted by another factor `discount * trace`, up to the
    end of the episode. A failure removes `V(next)`. A time limit does not: it only ends the sum.
    """
    errors = rewards + discount * next_values * (~failed) - values
    result = torch.empty_like(rewards)
    following = torch.zeros_like(rewards[0])
    for step in range(len(rewards) - 1, -1, -1):
        following = errors[step] + discount * trace * following * (~ended[step])
        result[step] = following
    return result
