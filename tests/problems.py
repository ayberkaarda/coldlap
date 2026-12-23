"""Small worlds with a known best policy."""

import numpy as np

from direksiyon.compiled import Floats
from direksiyon.learn.environment import Step


class Target:
    """One step per episode: the reward is highest for one known action per observation.

    The best action is 0.8·x for the first observed number x, and the best reward is 0.
    """

    observation_size = 2
    action_size = 1

    def __init__(self, worlds: int, seed: int) -> None:
        self.worlds = worlds
        self.random = np.random.default_rng(seed)
        self.now = self.reset()

    def reset(self) -> Floats:
        self.now = self.random.uniform(-1.0, 1.0, (self.worlds, 2))
        return self.now

    def step(self, actions: Floats) -> Step:
        reward = -((actions[:, 0] - 0.8 * self.now[:, 0]) ** 2)
        reached = self.now
        everyone = np.ones(self.worlds, dtype=np.bool_)
        return Step(self.reset(), reward, reached, failed=everyone, stopped=~everyone)


class Regulator:
    """A cart that has to be brought to rest at 0: x' = x + 0.1·v, v' = v + 0.1·2·a.

    Cost and dynamics are linear and quadratic, so the best policy follows from the Riccati
    equation. The world never fails. It is only cut off after `limit` steps.
    """

    observation_size = 2
    action_size = 1
    A = np.array([[1.0, 0.1], [0.0, 1.0]])
    B = np.array([[0.0], [0.2]])
    Q = np.diag([1.0, 0.1])
    R = np.array([[0.05]])

    def __init__(self, worlds: int, seed: int, limit: int = 50) -> None:
        self.worlds = worlds
        self.random = np.random.default_rng(seed)
        self.limit = limit
        self.state = np.zeros((worlds, 2))
        self.age = np.zeros(worlds, dtype=np.int64)

    def _fresh(self, count: int) -> Floats:
        return self.random.uniform(-0.5, 0.5, (count, 2))

    def reset(self) -> Floats:
        self.state = self._fresh(self.worlds)
        # Different ages, so that the worlds do not all restart in the same step.
        self.age = self.random.integers(self.limit, size=self.worlds)
        return self.state.copy()

    @classmethod
    def cost(cls, state: Floats, actions: Floats) -> Floats:
        return np.asarray(
            np.einsum("wi,ij,wj->w", state, cls.Q, state)
            + np.einsum("wi,ij,wj->w", actions, cls.R, actions)
        )

    def step(self, actions: Floats) -> Step:
        reward = -self.cost(self.state, actions)
        self.state = self.state @ self.A.T + actions @ self.B.T
        reached = self.state.copy()
        self.age += 1
        stopped = self.age >= self.limit
        self.state[stopped] = self._fresh(int(stopped.sum()))
        self.age[stopped] = 0
        return Step(self.state.copy(), reward, reached, np.zeros_like(stopped), stopped)

    @classmethod
    def best(cls, discount: float) -> tuple[Floats, Floats]:
        """Gain K of the best policy a = -K·s, and P with best cost s'·P·s."""
        a, b = np.sqrt(discount) * cls.A, np.sqrt(discount) * cls.B
        p = cls.Q
        for _ in range(5000):
            gain = np.linalg.solve(cls.R + b.T @ p @ b, b.T @ p @ a)
            p = cls.Q + a.T @ p @ (a - b @ gain)
        return gain, p


class Endless:
    """Every step gives reward 1 and nothing else happens. Only a time limit cuts it off."""

    observation_size = 1
    action_size = 1

    def __init__(self, worlds: int, limit: int, *, fails: bool = False) -> None:
        self.worlds = worlds
        self.limit = limit
        self.fails = fails
        self.age = np.zeros(worlds, dtype=np.int64)

    def reset(self) -> Floats:
        self.age = np.arange(self.worlds) % self.limit
        return np.zeros((self.worlds, 1))

    def step(self, actions: Floats) -> Step:
        self.age += 1
        over = self.age >= self.limit
        self.age[over] = 0
        same = np.zeros((self.worlds, 1))
        nobody = np.zeros_like(over)
        failed, stopped = (over, nobody) if self.fails else (nobody, over)
        return Step(same, np.ones(len(actions)), same, failed, stopped)
