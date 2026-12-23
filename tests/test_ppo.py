import math

import numpy as np
import pytest
import torch
from hypothesis import given
from hypothesis import strategies as st

from direksiyon.learn.advantage import advantages
from direksiyon.learn.policy import Bounds, Policy, Scaler
from direksiyon.learn.ppo import Learner, PpoConfig
from tests.problems import Endless, Regulator, Target


@given(st.integers(0, 10**6), st.floats(0.0, 0.999), st.floats(0.0, 1.0))
def test_advantages_equal_the_direct_sum(seed: int, discount: float, trace: float) -> None:
    random = np.random.default_rng(seed)
    steps, worlds = 12, 3
    rewards, values, following = random.normal(size=(3, steps, worlds))
    failed = random.random((steps, worlds)) < 0.15
    ended = failed | (random.random((steps, worlds)) < 0.15)
    expected = np.zeros((steps, worlds))
    for w in range(worlds):
        for t in range(steps):
            for k in range(t, steps):
                future = 0.0 if failed[k, w] else discount * following[k, w]
                error = rewards[k, w] + future - values[k, w]
                expected[t, w] += (discount * trace) ** (k - t) * error
                if ended[k, w]:
                    break
    tensors = [torch.from_numpy(a) for a in (rewards, values, following, failed, ended)]
    found = advantages(
        tensors[0], tensors[1], tensors[2], tensors[3], tensors[4], discount=discount, trace=trace
    )
    np.testing.assert_allclose(found.numpy(), expected, atol=1e-10)


@pytest.mark.parametrize("bounds", Bounds)
def test_density_matches_a_reference(bounds: Bounds) -> None:
    policy = Policy(3, 2, 8, 8, bounds)
    mean = torch.tensor([[0.3, -0.2], [1.5, 0.0]])
    sample = torch.tensor([[0.1, 0.5], [-2.0, 1.0]])
    normal = torch.distributions.Normal(mean, policy.log_spread.exp())
    if bounds is Bounds.TANH:
        squashed = torch.distributions.TransformedDistribution(
            normal, [torch.distributions.TanhTransform()]
        )
        expected = squashed.log_prob(sample.tanh()).sum(-1)
    else:
        expected = normal.log_prob(sample).sum(-1)
    torch.testing.assert_close(policy.log_density(mean, sample), expected, atol=1e-4, rtol=1e-4)
    torch.testing.assert_close(policy.entropy(), normal.entropy()[0].sum())
    assert policy.log_density(mean, sample * 50.0).isfinite().all()


def test_scaler_equals_the_statistics_of_all_data() -> None:
    data = torch.randn(1000, 4, dtype=torch.float64) * torch.tensor([1.0, 5.0, 0.1, 2.0]) + 3.0
    scaler = Scaler(4)
    for part in data.split([1, 299, 700]):
        scaler.include(part)
    torch.testing.assert_close(scaler.mean, data.mean(0))
    torch.testing.assert_close(scaler.variance, data.var(0, correction=0))
    scaled = scaler(data.float())
    torch.testing.assert_close(scaled.mean(0), torch.zeros(4), atol=1e-5, rtol=0)


@pytest.mark.parametrize("bounds", Bounds)
def test_ppo_finds_the_best_action(bounds: Bounds) -> None:
    config = PpoConfig(steps=4, batch=512, passes=8, learning_rate=3e-3, bounds=bounds)
    learner = Learner(Target(512, seed=1), config, seed=1)
    for i in range(45):
        learner.round(1.0 - i / 45)
    states = torch.rand(2000, 2) * 2.0 - 1.0
    with torch.no_grad():
        error = learner.policy(states)[:, 0] - 0.8 * states[:, 0]
    assert float(error.square().mean().sqrt()) < 0.05


def test_ppo_solves_the_regulator() -> None:
    config = PpoConfig(steps=32, batch=2048, passes=8, learning_rate=2e-3, discount=0.95)
    learner = Learner(Regulator(256, seed=2), config, seed=2)
    for i in range(50):
        learner.round(1.0 - i / 50)

    gain, matrix = Regulator.best(config.discount)
    start = np.random.default_rng(9).uniform(-0.5, 0.5, (4000, 2))
    state, cost = start.copy(), np.zeros(len(start))
    for t in range(200):
        with torch.no_grad():
            action = learner.policy(torch.from_numpy(state).float()).double().numpy()
        cost += config.discount**t * Regulator.cost(state, action)
        state = state @ Regulator.A.T + action @ Regulator.B.T
    best = np.einsum("wi,ij,wj->w", start, matrix, start)
    assert np.abs(start @ gain.T).max() < 6.0
    # The formula ignores that actions are limited, so it is a bound that nobody can beat.
    assert best.mean() <= cost.mean() < 1.1 * best.mean()


def test_a_time_limit_is_not_a_failure() -> None:
    config = PpoConfig(steps=16, batch=512, passes=8, learning_rate=3e-3, discount=0.9, trace=0.9)
    judged = []
    for fails in (False, True):
        learner = Learner(Endless(128, limit=5, fails=fails), config, seed=3)
        for _ in range(35):
            learner.round()
        with torch.no_grad():
            judged.append(float(learner.policy.value(torch.zeros(1, 1))))
    # An endless reward of 1 is worth 1 / (1 - 0.9) = 10. Failing after at most five steps is
    # worth the mean of (1 - 0.9ⁿ) / (1 - 0.9) for n = 1 to 5.
    assert judged[0] == pytest.approx(10.0, abs=0.3)
    assert judged[1] == pytest.approx(sum((1 - 0.9**n) / 0.1 for n in range(1, 6)) / 5, abs=0.3)


def test_the_same_seed_gives_the_same_policy() -> None:
    def weights() -> torch.Tensor:
        learner = Learner(Regulator(32, seed=5), PpoConfig(steps=8, batch=64), seed=5)
        for _ in range(3):
            learner.round()
        return torch.cat([p.detach().flatten() for p in learner.policy.parameters()])

    first = weights()
    assert torch.equal(first, weights())
    assert not math.isnan(float(first.sum()))
