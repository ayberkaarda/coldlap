"""What the learning code needs from a world."""

from dataclasses import dataclass
from typing import Protocol

from direksiyon.compiled import Flags, Floats


@dataclass(frozen=True, eq=False)
class Step:
    """The result of one action per world.

    A world that has ended starts again at once. `observation` belongs to the new episode and
    `reached` to the old one, so the value of the state that was reached is not lost.
    """

    observation: Floats
    reward: Floats
    reached: Floats
    failed: Flags
    """The episode is over and nothing follows. The state that was reached is worth nothing."""
    stopped: Flags
    """The episode was cut off, for example by a time limit. The state keeps its value."""


class Environment(Protocol):
    """Several independent worlds that are stepped together."""

    @property
    def worlds(self) -> int: ...

    @property
    def observation_size(self) -> int: ...

    @property
    def action_size(self) -> int: ...

    def reset(self) -> Floats:
        """Start all worlds and return their observations."""
        ...

    def step(self, actions: Floats) -> Step:
        """Apply actions between -1 and 1."""
        ...
