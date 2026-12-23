"""Proximal policy optimisation.

A round collects steps from all worlds with the current policy, estimates advantages, and then
improves policy and critic for a few passes over the same data. The ratio between new and old
density is clipped, so a pass cannot move the policy far from the one that collected the data.
"""

from collections.abc import Iterator
from dataclasses import dataclass

import numpy as np
import torch
from pydantic import BaseModel, ConfigDict, Field
from torch import Tensor, nn

from direksiyon.compiled import Floats
from direksiyon.learn.advantage import advantages
from direksiyon.learn.environment import Environment
from direksiyon.learn.policy import Bounds, Policy


class PpoConfig(BaseModel):
    """Settings of the algorithm. The defaults are used for the published results."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    steps: int = Field(default=64, ge=1)
    """Steps per world and round."""
    passes: int = Field(default=6, ge=1)
    batch: int = Field(default=4096, ge=2)
    learning_rate: float = Field(default=5e-4, gt=0.0)
    discount: float = Field(default=0.99, ge=0.0, lt=1.0)
    trace: float = Field(default=0.95, ge=0.0, le=1.0)
    clip: float = Field(default=0.2, gt=0.0)
    value_weight: float = Field(default=0.5, ge=0.0)
    entropy_weight: float = Field(default=0.001, ge=0.0)
    max_gradient: float = Field(default=0.5, gt=0.0)
    max_divergence: float = Field(default=0.02, gt=0.0)
    """The passes stop early when the policy has moved this far (KL, estimated)."""
    hidden: int = Field(default=64, ge=1)
    critic: int = Field(default=128, ge=1)
    bounds: Bounds = Bounds.CLIP


@dataclass(frozen=True)
class RoundReport:
    """Numbers that show how a round went."""

    mean_reward: float
    divergence: float
    clipped: float
    value_error: float
    explained: float
    """Share of the variance of the returns that the critic predicts. 1 is perfect."""
    spread: float
    passes: int


@dataclass(frozen=True, eq=False)
class _Rollout:
    observations: Tensor
    samples: Tensor
    densities: Tensor
    advantages: Tensor
    returns: Tensor
    mean_reward: float
    explained: float


class Learner:
    """Holds policy, optimiser and the state of the worlds between rounds."""

    def __init__(self, environment: Environment, config: PpoConfig, seed: int) -> None:
        self.environment = environment
        self.config = config
        torch.manual_seed(seed)  # The initial weights come from the global generator.
        self.policy = Policy(
            environment.observation_size,
            environment.action_size,
            config.hidden,
            config.critic,
            config.bounds,
        )
        self.random = torch.Generator().manual_seed(seed)
        self.optimiser = torch.optim.Adam(self.policy.parameters(), config.learning_rate, eps=1e-5)
        self.steps = 0
        """Steps of all worlds together since the start."""
        self._observation = _tensor(environment.reset())
        self.policy.scaler.include(self._observation)

    def round(self, rate_factor: float = 1.0) -> RoundReport:
        """Collect once and learn from it. `rate_factor` scales the learning rate."""
        for group in self.optimiser.param_groups:
            group["lr"] = self.config.learning_rate * rate_factor
        rollout = self._collect()
        report = self._improve(rollout)
        # Only now, so that the densities above belong to the scaling they were made with.
        self.policy.scaler.include(rollout.observations)
        return report

    @torch.no_grad()
    def _collect(self) -> _Rollout:
        steps, worlds = self.config.steps, self.environment.worlds
        policy = self.policy
        observations = torch.empty(steps, worlds, self.environment.observation_size)
        samples = torch.empty(steps, worlds, self.environment.action_size)
        densities, rewards, values, next_values = torch.empty(4, steps, worlds)
        failed, ended = torch.empty(2, steps, worlds, dtype=torch.bool)
        spread = policy.log_spread.exp()
        value = policy.value(self._observation)
        for t in range(steps):
            mean = policy.mean(self._observation)
            sample = mean + spread * torch.randn(mean.shape, generator=self.random)
            observations[t], samples[t], values[t] = self._observation, sample, value
            densities[t] = policy.log_density(mean, sample)
            result = self.environment.step(policy.bounded(sample).double().numpy())
            rewards[t] = _tensor(result.reward)
            failed[t] = torch.from_numpy(result.failed)
            ended[t] = torch.from_numpy(result.failed | result.stopped)
            self._observation = _tensor(result.observation)
            value = policy.value(self._observation)
            next_values[t] = value
            over = torch.from_numpy(np.flatnonzero(result.stopped & ~result.failed))
            if len(over):
                next_values[t, over] = policy.value(_tensor(result.reached)[over])
        self.steps += steps * worlds
        gains = advantages(
            rewards, values, next_values, failed, ended, self.config.discount, self.config.trace
        )
        returns = gains + values
        return _Rollout(
            observations=observations.flatten(0, 1),
            samples=samples.flatten(0, 1),
            densities=densities.flatten(),
            advantages=gains.flatten(),
            returns=returns.flatten(),
            mean_reward=float(rewards.mean()),
            explained=1.0 - float(gains.var() / returns.var().clamp_min(1e-12)),
        )

    def _batches(self, size: int) -> Iterator[Tensor]:
        # A small rest is dropped, because its advantages could not be scaled well.
        order = torch.randperm(size, generator=self.random)
        batch = min(self.config.batch, size)
        for start in range(0, size - batch + 1, batch):
            yield order[start : start + batch]

    def _improve(self, rollout: _Rollout) -> RoundReport:
        config, policy = self.config, self.policy
        divergence = clipped = value_error = 0.0
        done = 0
        for _ in range(config.passes):
            totals = torch.zeros(3)
            count = 0
            for chosen in self._batches(len(rollout.returns)):
                observation = rollout.observations[chosen]
                density = policy.log_density(policy.mean(observation), rollout.samples[chosen])
                change = density - rollout.densities[chosen]
                ratio = change.exp()
                gain = rollout.advantages[chosen]
                gain = (gain - gain.mean()) / (gain.std() + 1e-8)
                limited = ratio.clamp(1.0 - config.clip, 1.0 + config.clip)
                policy_loss = -torch.minimum(ratio * gain, limited * gain).mean()
                value_loss = (policy.value(observation) - rollout.returns[chosen]).square().mean()
                loss = (
                    policy_loss
                    + config.value_weight * value_loss
                    - config.entropy_weight * policy.entropy()
                )
                self.optimiser.zero_grad(set_to_none=True)
                loss.backward()  # type: ignore[no-untyped-call]
                nn.utils.clip_grad_norm_(policy.parameters(), config.max_gradient)
                self.optimiser.step()
                with torch.no_grad():
                    outside = (ratio - 1.0).abs() > config.clip
                    totals += torch.stack(
                        [(ratio - 1.0 - change).mean(), outside.float().mean(), value_loss]
                    )
                count += 1
            divergence, clipped, value_error = (totals / count).tolist()
            done += 1
            if divergence > config.max_divergence:
                break
        return RoundReport(
            mean_reward=rollout.mean_reward,
            divergence=divergence,
            clipped=clipped,
            value_error=value_error,
            explained=rollout.explained,
            spread=float(policy.log_spread.detach().exp().mean()),
            passes=done,
        )


def _tensor(array: Floats) -> Tensor:
    return torch.from_numpy(array.astype(np.float32))
