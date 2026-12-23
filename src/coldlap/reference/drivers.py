"""Controllers that drive planned laps in the simulator, many tracks at a time.

They decide as often as the policy does and send the same kind of actions.
"""

from collections.abc import Sequence

import numpy as np

from coldlap.compiled import Floats, Ints
from coldlap.evaluate.laps import Driver
from coldlap.learn.driving import DECISION_TIME
from coldlap.reference.line import RacingLine, minimum_curvature, speed_profile
from coldlap.reference.plan import Plan
from coldlap.sim import vehicle as car
from coldlap.sim.batch import Fleet
from coldlap.track import Track

STIFFNESS = 3.5
"""How fast an error in the position is corrected, in 1/s."""
SPEED_GAIN = 4.0

PURSUIT_GRIP = 0.75
"""Share of the grip that the hand-written driver plans with. Chosen on validation tracks."""
PURSUIT_EDGE = 0.3


def _stacked(rows: Sequence[Floats]) -> Floats:
    """Rows of different lengths in one array. The last value of a row is repeated."""
    longest = max(len(row) for row in rows)
    return np.stack([np.pad(row, (0, longest - len(row)), mode="edge") for row in rows])


def _pedal(push: Floats, speed: Floats) -> Floats:
    """The pedal position that gives an acceleration."""
    drive = np.minimum(car.MAX_DRIVE, car.MAX_POWER / np.maximum(speed, 0.1))
    return np.asarray(np.where(push > 0.0, push / drive, push / car.MAX_BRAKE).clip(-1.0, 1.0))


def _turned(angle: Floats) -> Floats:
    """The same angle between -π and π."""
    return np.asarray((angle + np.pi) % (2.0 * np.pi) - np.pi)


def tracking_driver(plans: Sequence[Plan]) -> Driver:
    """Follow one planned lap per car.

    The planned steering and acceleration are sent as they are. Errors in position, direction and
    speed add corrections. Steering looks half a decision ahead, because it is then held.
    """
    offset, angle, speed, steer, push = (
        _stacked([getattr(plan, name) for plan in plans])
        for name in ("offset", "angle", "speed", "steer", "push")
    )
    last = np.array([len(plan.speed) - 1 for plan in plans])
    # Under constant acceleration the square of the speed grows evenly with the distance. The
    # speed itself does not, which matters in the first metres after the start.
    energy = speed**2

    def drive(fleet: Fleet) -> Floats:
        arrays = fleet.tracks.arrays
        nodes = arrays.nodes[fleet.track]
        spacing = arrays.spacing[fleet.track]
        # A car that rolls back over the line is still at the start of its lap.
        along = np.clip(fleet.progress / spacing, 0.0, last)
        rows: Ints = np.arange(len(fleet))

        def at(values: Floats, place: Floats) -> Floats:
            place = np.minimum(place, last)
            node = np.minimum(place.astype(np.int64), last - 1)
            part = place - node
            result: Floats = values[rows, node] * (1.0 - part) + values[rows, node + 1] * part
            return result

        first = arrays.first[fleet.track]
        a = first + fleet.segment
        b = first + (fleet.segment + 1) % nodes
        tx = arrays.tx[a] + (arrays.tx[b] - arrays.tx[a]) * fleet.passed
        ty = arrays.ty[a] + (arrays.ty[b] - arrays.ty[a]) * fleet.passed
        direction = np.arctan2(ty, tx)

        now = fleet.state[:, car.SPEED]
        ahead = along + now * 0.75 * DECISION_TIME / spacing
        aside = fleet.offset - at(offset, along)
        turned = _turned(fleet.state[:, car.HEADING] - direction - at(angle, along))
        moving = np.maximum(now, 5.0)
        correction = car.WHEELBASE * (
            STIFFNESS**2 / moving**2 * aside + 2.0 * STIFFNESS / moving * turned
        )
        wanted = at(steer, ahead) - correction
        force = at(push, ahead) + SPEED_GAIN * (np.sqrt(at(energy, along)) - now)
        return np.column_stack([(wanted / car.MAX_STEER).clip(-1.0, 1.0), _pedal(force, now)])

    return drive


def pursuit_driver(lines: Sequence[RacingLine], speeds: Sequence[Floats]) -> Driver:
    """The hand-written driver: steer at a point further along the racing line.

    The distance to that point grows with the speed. The pedal follows the speed profile.
    """
    points_x, points_y = (_stacked([line.points[:, axis] for line in lines]) for axis in (0, 1))
    profile = _stacked(speeds)

    def drive(fleet: Fleet) -> Floats:
        nodes = fleet.tracks.arrays.nodes[fleet.track]
        spacing = fleet.tracks.arrays.spacing[fleet.track]
        rows: Ints = np.arange(len(fleet))
        now = fleet.state[:, car.SPEED]
        reach = 2.5 + 0.35 * now
        node = (fleet.segment + np.ceil(reach / spacing).astype(np.int64)) % nodes
        dx = points_x[rows, node] - fleet.state[:, car.X]
        dy = points_y[rows, node] - fleet.state[:, car.Y]
        aside = _turned(np.arctan2(dy, dx) - fleet.state[:, car.HEADING])
        steer = np.arctan2(2.0 * car.WHEELBASE * np.sin(aside), np.hypot(dx, dy))
        # The next node, because the profile starts at 0 and the car would never leave.
        coming = profile[rows, (fleet.segment + 2) % nodes]
        coming = np.where(fleet.progress > 5.0, coming, np.maximum(coming, 4.0))
        force = SPEED_GAIN * (coming - now)
        return np.column_stack([(steer / car.MAX_STEER).clip(-1.0, 1.0), _pedal(force, now)])

    return drive


def baseline_driver(tracks: Sequence[Track]) -> Driver:
    """The hand-written driver for a set of tracks, one car each."""
    lines = [minimum_curvature(track, PURSUIT_EDGE) for track in tracks]
    return pursuit_driver(lines, [speed_profile(line, PURSUIT_GRIP * car.GRIP) for line in lines])
