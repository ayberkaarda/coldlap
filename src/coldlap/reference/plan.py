"""A planned lap, as it passes from the solver to the driver."""

from dataclasses import dataclass

from coldlap.compiled import Floats


@dataclass(frozen=True, eq=False)
class Plan:
    """A planned lap. All arrays have one value per node, plus one at the finish line."""

    time: Floats
    offset: Floats
    angle: Floats
    """Heading of the car minus the direction of the road."""
    speed: Floats
    steer: Floats
    push: Floats
    """Acceleration by engine or brakes, in m/s²."""
