"""The world in which the policy learns to drive.

This is the only place where the simulator and the rewards meet.
"""

import math

import numpy as np
from pydantic import BaseModel, ConfigDict, Field

from direksiyon.compiled import Flags, Floats, Ints
from direksiyon.learn.environment import Step
from direksiyon.sim import observation, vehicle
from direksiyon.sim.batch import Fleet
from direksiyon.track import TrackSet
from direksiyon.track.generate import Split, generate

ACTION_REPEAT = 2
"""Time steps for which an action is held. The policy decides 20 times per second."""
DECISION_TIME = ACTION_REPEAT * vehicle.TIME_STEP


class RewardConfig(BaseModel):
    """What the car is paid for."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    progress: float = Field(default=0.1, ge=0.0)
    """Per metre along the centre line. Driving backwards costs the same amount."""
    failure: float = Field(default=5.0, ge=0.0)
    """Price of leaving the road."""
    jerk: float = Field(default=0.02, ge=0.0)
    """Price of moving the steering command from one end to the other."""
    slip: float = Field(default=0.0, ge=0.0)
    """Price per decision of asking for twice the grip."""


class CurriculumConfig(BaseModel):
    """Which training tracks are used when.

    The tracks are sorted by their measured difficulty. Cars get tracks from the easy end up to a
    limit, and the limit rises while enough episodes end without a failure.
    """

    model_config = ConfigDict(frozen=True, extra="forbid")

    start: float = Field(default=0.15, gt=0.0, le=1.0)
    """Share of the tracks that are open at the start. 1 switches the curriculum off."""
    end: float = Field(default=1.0, gt=0.0, le=1.0)
    rise: float = Field(default=0.01, gt=0.0)
    """Share that is added per round of learning."""
    wanted: float = Field(default=0.7, ge=0.0, le=1.0)
    """Share of episodes without a failure that opens more tracks."""


class DrivingConfig(BaseModel):
    """The driving world."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    cars: int = Field(default=512, ge=1)
    tracks: int = Field(default=4096, ge=1)
    level: float | None = Field(default=None, ge=0.0, le=1.0)
    """Level of the generator for all tracks, or random levels."""
    seconds: float = Field(default=30.0, gt=0.0)
    """Time limit of an episode. It cuts the episode off and is not a failure."""
    reward: RewardConfig = RewardConfig()
    curriculum: CurriculumConfig = CurriculumConfig()
    hidden_inputs: tuple[str, ...] = ()
    """Inputs that are always 0. Ablations use this."""


def input_mask(hidden: tuple[str, ...]) -> Floats:
    """1 for every input the policy may see, 0 for the hidden ones.

    A name hides all inputs that start with it, so `curvature` hides every curvature.
    """
    mask = np.ones(observation.SIZE)
    for prefix in hidden:
        found = [i for i, name in enumerate(observation.NAMES) if name.startswith(prefix)]
        if not found:
            raise ValueError(f"no input is called {prefix}")
        mask[found] = 0.0
    return mask


class DrivingEnvironment:
    """Cars that start at random places of random training tracks."""

    observation_size = observation.SIZE
    action_size = 2

    def __init__(self, config: DrivingConfig, seed: int, tracks: TrackSet | None = None) -> None:
        self.config = config
        self.worlds = config.cars
        self.random = np.random.default_rng([seed, 0])
        if tracks is None:
            # Every seed trains on its own tracks. The stream is the training split's alone.
            first = seed * 10_000_000
            made = [generate(Split.TRAIN, first + i, config.level) for i in range(config.tracks)]
            tracks = TrackSet(sorted(made, key=lambda track: track.difficulty))
        self.tracks = tracks
        self.open = config.curriculum.start
        """Share of the tracks, from the easy end, that are in use."""
        self.limit = math.ceil(config.seconds / DECISION_TIME)
        self.fleet = Fleet.standing(tracks, np.zeros(self.worlds, dtype=np.int64))
        self.age = np.zeros(self.worlds, dtype=np.int64)
        self.steering = np.zeros(self.worlds)
        self.mask = input_mask(config.hidden_inputs)
        self.ended = 0
        self.unfailed = 0

    def _restart(self, cars: Ints) -> None:
        usable = max(1, round(self.open * len(self.tracks)))
        track = self.random.integers(usable, size=len(cars))
        node = self.random.integers(self.tracks.arrays.nodes[track])
        self.fleet.place(cars, track, node)
        self.age[cars] = 0
        self.steering[cars] = 0.0

    def _observe(self) -> Floats:
        seen = np.empty((self.worlds, observation.SIZE))
        observation.observe(self.fleet, seen)
        return np.asarray(seen * self.mask)

    def reset(self) -> Floats:
        self._restart(np.arange(self.worlds))
        # Spread the ages, so that the episodes do not all end in the same step.
        self.age = self.random.integers(self.limit, size=self.worlds)
        return self._observe()

    def reward(self, moved: Floats, turned: Floats, slip: Floats, failed: Flags) -> Floats:
        """Pay for one decision."""
        price = self.config.reward
        return np.asarray(
            price.progress * moved
            - price.jerk * np.abs(turned) / 2.0
            - price.slip * slip
            - price.failure * failed
        )

    def step(self, actions: Floats) -> Step:
        before = self.fleet.progress.copy()
        self.fleet.advance(actions, ACTION_REPEAT)
        self.age += 1
        failed = self.fleet.failed.copy()
        stopped = ~failed & (self.age >= self.limit)
        reward = self.reward(
            moved=self.fleet.progress - before,
            turned=actions[:, 0] - self.steering,
            slip=self.fleet.state[:, vehicle.SLIP],
            failed=failed,
        )
        self.steering = actions[:, 0].copy()
        reached = self._observe()
        over = np.flatnonzero(failed | stopped)
        self.ended += len(over)
        self.unfailed += int(stopped.sum())
        if len(over) == 0:
            return Step(reached, reward, reached, failed, stopped)
        self._restart(over)
        return Step(self._observe(), reward, reached, failed, stopped)

    def end_round(self) -> float:
        """Close the statistics of a round and maybe open harder tracks.

        Returns the share of episodes that ended without a failure.
        """
        share = self.unfailed / self.ended if self.ended else 0.0
        plan = self.config.curriculum
        if self.ended and share >= plan.wanted and self.open < plan.end:
            self.open = min(plan.end, self.open + plan.rise)
        self.ended = self.unfailed = 0
        return share
