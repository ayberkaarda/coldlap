"""Turns a stroke of a hand into a road, or says where and why it cannot.

The playground has a TypeScript version of this file. Golden vectors keep them equal.
"""

import math
from dataclasses import dataclass

import numpy as np

from direksiyon.compiled import Floats, kernel
from direksiyon.track import geometry
from direksiyon.track.model import SPACING, Track
from direksiyon.track.validate import (
    MAX_LENGTH,
    MIN_LENGTH,
    MIN_RADIUS,
    Problem,
    Reason,
    find_problem,
)

HALF_WIDTH = 3.2
"""Half-width of a drawn road, in metres."""
FINE = 0.6
END_SHARE = 0.22
"""Share of the stroke at each end in which the closing point is searched."""
CUT_COST = 0.12
"""Metres of gap that are accepted to keep one more metre of the stroke."""
MAX_GAP = 16.0
MAX_GAP_SHARE = 0.16
SMOOTHING = 2.0
EASED_RADIUS = 1.07 * MIN_RADIUS
MAX_SHIFT = 8.0
"""How far the repaired line may lie from the drawn one, in metres."""


@dataclass(frozen=True, eq=False)
class Repair:
    """The outcome for one stroke: a valid track, or the problem that prevents one."""

    track: Track | None
    problem: Problem | None


@kernel
def _closing_nodes(points: Floats) -> tuple[int, int]:
    """The node near the start and the node near the end that are joined.

    A stroke often runs past its start. Cutting such a tail costs a little, a gap costs more.
    """
    count = len(points)
    window = math.floor(count * END_SHARE)
    best = math.inf
    found = (0, count - 1)
    for i in range(window):
        for j in range(count - window, count):
            gap = math.hypot(points[i, 0] - points[j, 0], points[i, 1] - points[j, 1])
            cost = gap + CUT_COST * FINE * (i + count - 1 - j)
            if cost < best:
                best = cost
                found = (i, j)
    return found


@kernel
def _largest_shift(points: Floats, drawn: Floats) -> tuple[float, int]:
    """The node that lies farthest from the drawn line, and its distance."""
    worst = 0.0
    node = 0
    for i in range(len(points)):
        nearest = math.inf
        for j in range(len(drawn)):
            dx = points[i, 0] - drawn[j, 0]
            dy = points[i, 1] - drawn[j, 1]
            nearest = min(nearest, dx * dx + dy * dy)
        if nearest > worst:
            worst = nearest
            node = i
    return math.sqrt(worst), node


def _refused(reason: Reason, point: Floats) -> Repair:
    return Repair(None, Problem(reason, float(point[0]), float(point[1])))


def _closed_line(stroke: Floats) -> Floats | Problem:
    size = geometry.length(stroke, False)
    end = stroke[-1]
    if size < 0.8 * MIN_LENGTH:
        return Problem(Reason.TOO_SHORT, float(end[0]), float(end[1]))
    if size > 1.5 * MAX_LENGTH:
        return Problem(Reason.TOO_LONG, float(end[0]), float(end[1]))
    fine = geometry.resample(stroke, FINE, False)
    first, last = _closing_nodes(fine)
    gap = math.hypot(*(fine[first] - fine[last]))
    if gap > max(MAX_GAP, MAX_GAP_SHARE * size):
        return Problem(Reason.OPEN, float(end[0]), float(end[1]))
    # Without a gap, the last node would repeat the first one.
    return fine[first : last + (1 if gap > FINE / 2 else 0)]


def repair(stroke: Floats) -> Repair:
    """Close, smooth and widen a stroke given in metres.

    A line that can be driven as it is stays as it is.
    """
    stroke = np.asarray(stroke, dtype=np.float64)
    if stroke.ndim != 2 or stroke.shape[1] != 2:
        raise ValueError(f"a stroke is a list of points, not an array of shape {stroke.shape}")
    if not np.isfinite(stroke).all():
        return Repair(None, Problem(Reason.NOT_FINITE, 0.0, 0.0))
    if len(stroke) < 3:
        return _refused(Reason.TOO_SHORT, stroke[-1] if len(stroke) else np.zeros(2))
    line = _closed_line(stroke)
    if isinstance(line, Problem):
        return Repair(None, line)

    untouched = Track.from_line(line, HALF_WIDTH)
    if find_problem(untouched) is None:
        return Repair(untouched, None)

    even = geometry.resample(line, SPACING, True)
    eased, wide_enough = geometry.ease(geometry.smooth(even, SMOOTHING), EASED_RADIUS, SPACING)
    if not wide_enough:
        return _refused(Reason.TOO_TIGHT, eased[int(np.argmax(np.abs(geometry.curvature(eased))))])
    shift, node = _largest_shift(eased, even)
    if shift > MAX_SHIFT:
        return _refused(Reason.TOO_TIGHT, eased[node])
    track = Track.from_line(eased, HALF_WIDTH)
    problem = find_problem(track)
    return Repair(None, problem) if problem else Repair(track, None)
