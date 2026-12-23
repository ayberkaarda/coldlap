"""Racing line and speed profile."""

import math
from dataclasses import dataclass

import numpy as np
from scipy.optimize import lsq_linear
from scipy.sparse import coo_array, diags_array, vstack

from coldlap.compiled import Floats
from coldlap.sim import vehicle as car
from coldlap.track import Track, geometry

ROUNDS = 3


@dataclass(frozen=True, eq=False)
class RacingLine:
    """A closed path on the road, with one point for every node of the centre line."""

    offset: Floats
    """Distance from the centre line at each node, positive to the left."""
    points: Floats
    curvature: Floats
    gaps: Floats
    """Distance from each point to the next."""


def line_at(track: Track, offset: Floats) -> RacingLine:
    """The path with the given distances from the centre line."""
    normal = np.column_stack([-track.tangent[:, 1], track.tangent[:, 0]])
    points = track.points + offset[:, None] * normal
    gaps = np.hypot(*(np.roll(points, -1, axis=0) - points).T)
    return RacingLine(offset, points, geometry.curvature(points), gaps)


def minimum_curvature(track: Track, margin: float) -> RacingLine:
    """The path that bends least in total, which is close to the fastest one.

    `margin` keeps the side of the car away from the edge.

    The curvature of a path is the part of its second difference that points sideways, divided by
    the square of the distance between its points. With direction and distances taken from the
    previous solution, it is linear in the offsets. Each round is then a least-squares problem
    with limits.
    """
    count = len(track)
    room = np.maximum(track.half_width - car.HALF_WIDTH - margin, 0.01)
    rows = np.arange(count)
    second = coo_array(
        (
            np.concatenate([np.ones(count), np.full(count, -2.0), np.ones(count)]),
            (np.tile(rows, 3), np.concatenate([(rows - 1) % count, rows, (rows + 1) % count])),
        ),
        shape=(count, count),
    ).tocsr()
    normal = np.column_stack([-track.tangent[:, 1], track.tangent[:, 0]])
    line = line_at(track, np.zeros(count))
    for _ in range(ROUNDS):
        tangent = geometry.tangents(line.points)
        gap2 = (0.5 * (line.gaps + np.roll(line.gaps, 1))) ** 2
        sideways = (-tangent[:, 1] / gap2, tangent[:, 0] / gap2)
        parts = [diags_array(sideways[axis]) @ second for axis in (0, 1)]
        matrix = sum(parts[axis] @ diags_array(normal[:, axis]) for axis in (0, 1))
        fixed = sum(parts[axis] @ track.points[:, axis] for axis in (0, 1))
        # A tiny pull to the middle makes the solution unique on straights.
        solved = lsq_linear(
            vstack([matrix, diags_array(np.full(count, 1e-5))]).tocsr(),
            np.concatenate([-fixed, np.zeros(count)]),
            bounds=(-room, room),
            tol=1e-4,
            lsmr_tol="auto",
        )
        line = line_at(track, np.asarray(solved.x, dtype=np.float64))
    return line


def speed_profile(line: RacingLine, grip: float) -> Floats:
    """Fastest speed at every node of a lap from a standing start.

    Every bend limits the speed. A pass forwards then limits it by the engine and a pass
    backwards by the brakes, each with the part of the grip that cornering leaves.
    """
    bend = np.abs(line.curvature)
    count = len(bend)
    speed = np.minimum(np.sqrt(grip / np.maximum(bend, 1e-6)), car.TOP_SPEED)

    def left(v: float, k: float) -> float:
        return math.sqrt(max(0.0, grip * grip - (v * v * k) ** 2))

    speed[0] = 0.0
    for i in range(count - 1):
        v = float(speed[i])
        push = min(car.MAX_DRIVE, car.MAX_POWER / max(v, 0.1), left(v, float(bend[i])))
        push -= car.DRAG * v * v + car.ROLLING
        speed[i + 1] = min(speed[i + 1], math.sqrt(max(0.0, v * v + 2 * push * line.gaps[i])))
    for i in range(count - 2, 0, -1):
        v = float(speed[i + 1])
        brake = min(car.MAX_BRAKE, left(v, float(bend[i + 1]))) + car.DRAG * v * v + car.ROLLING
        speed[i] = min(speed[i], math.sqrt(v * v + 2 * brake * line.gaps[i]))
    return speed
