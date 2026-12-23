"""The only judge of whether a track may be driven.

The generator and the repair of drawings both end here.
"""

import math
from dataclasses import dataclass
from enum import StrEnum

import numpy as np

from direksiyon.compiled import Floats, kernel
from direksiyon.track.model import Track

MIN_LENGTH = 80.0
MAX_LENGTH = 1500.0
MIN_RADIUS = 6.0
MIN_HALF_WIDTH = 2.0
MAX_HALF_WIDTH = 5.0
MAX_BEND = 0.8
"""Largest half-width divided by radius. At 1 the inner edge would shrink to a point."""
MIN_GAP = 1.0
"""Ground between two parts of the road, in metres."""


class Reason(StrEnum):
    """Why a track cannot be driven."""

    TOO_SHORT = "too_short"
    TOO_LONG = "too_long"
    OPEN = "open"
    TOO_TIGHT = "too_tight"
    TOUCHES_ITSELF = "touches_itself"
    BAD_WIDTH = "bad_width"
    NOT_FINITE = "not_finite"


@dataclass(frozen=True)
class Problem:
    """A reason and the place where it was found."""

    reason: Reason
    x: float
    y: float


class InvalidTrackError(ValueError):
    """The track cannot be driven."""

    def __init__(self, problem: Problem) -> None:
        super().__init__(f"{problem.reason} at ({problem.x:.1f}, {problem.y:.1f})")
        self.problem = problem


@kernel
def closest_parts(points: Floats, half_width: Floats, spacing: float) -> tuple[int, int]:
    """Two nodes whose parts of the road are too close to each other, or (-1, -1).

    Neighbours along the road are always close, so a pair counts only if the way along the road
    is longer than half a circle whose diameter is the forbidden distance. A line that is shorter
    than this and still comes back so close has to bend more than that circle does, and the
    limit on the radius finds it.
    """
    count = len(points)
    worst = 0.0
    found = (-1, -1)
    for i in range(count):
        for j in range(i + 1, count):
            wanted = half_width[i] + half_width[j] + MIN_GAP
            dx = points[i, 0] - points[j, 0]
            dy = points[i, 1] - points[j, 1]
            distance2 = dx * dx + dy * dy
            if distance2 >= wanted * wanted:
                continue
            along = min(j - i, count - j + i) * spacing
            if along <= 0.5 * math.pi * wanted:
                continue
            missing = wanted - math.sqrt(distance2)
            if missing > worst:
                worst = missing
                found = (i, j)
    return found


def find_problem(track: Track) -> Problem | None:
    """The first problem of a track, or None if it can be driven."""
    if not (np.isfinite(track.points).all() and np.isfinite(track.half_width).all()):
        return Problem(Reason.NOT_FINITE, 0.0, 0.0)
    width = track.half_width
    radius = np.maximum(MIN_RADIUS, width / MAX_BEND)
    nodes = {
        Reason.TOO_SHORT: np.array([track.length < MIN_LENGTH]),
        Reason.TOO_LONG: np.array([track.length > MAX_LENGTH]),
        Reason.BAD_WIDTH: (width < MIN_HALF_WIDTH) | (width > MAX_HALF_WIDTH),
        Reason.TOO_TIGHT: np.abs(track.curvature) * radius > 1.0,
    }
    for reason, bad in nodes.items():
        if bad.any():
            x, y = track.points[int(np.argmax(bad))]
            return Problem(reason, float(x), float(y))
    first, second = closest_parts(track.points, width, track.spacing)
    if first >= 0:
        x, y = (track.points[first] + track.points[second]) / 2.0
        return Problem(Reason.TOUCHES_ITSELF, float(x), float(y))
    return None


def validated(track: Track) -> Track:
    """Return the track, or raise `InvalidTrackError`."""
    problem = find_problem(track)
    if problem is not None:
        raise InvalidTrackError(problem)
    return track
