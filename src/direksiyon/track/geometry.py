"""Closed polylines: resampling, curvature and smoothing.

The playground has a TypeScript version of this file. Loops are written out so that both can be
read side by side, and golden vectors keep them equal.
"""

import math

import numpy as np

from direksiyon.compiled import Floats, kernel

CURVATURE_REACH = 2
"""Nodes to each side that are used to measure the curvature of a node."""


@kernel
def length(points: Floats, closed: bool) -> float:
    """Length of a polyline."""
    count = len(points)
    total = 0.0
    for i in range(count if closed else count - 1):
        j = (i + 1) % count
        total += math.hypot(points[j, 0] - points[i, 0], points[j, 1] - points[i, 1])
    return total


@kernel
def resample(points: Floats, spacing: float, closed: bool) -> Floats:
    """Place nodes at equal distances along a polyline, as close to `spacing` as possible.

    An open line keeps both of its ends. A closed line does not repeat its first point.
    """
    count = len(points)
    segments = count if closed else count - 1
    ends = np.zeros(segments + 1)
    for i in range(segments):
        j = (i + 1) % count
        ends[i + 1] = ends[i] + math.hypot(points[j, 0] - points[i, 0], points[j, 1] - points[i, 1])
    total = ends[segments]
    steps = max(4, math.floor(total / spacing + 0.5))
    result = np.empty((steps if closed else steps + 1, 2))
    segment = 0
    for k in range(len(result)):
        along = total * k / steps
        while segment < segments - 1 and ends[segment + 1] < along:
            segment += 1
        size = ends[segment + 1] - ends[segment]
        part = (along - ends[segment]) / size if size > 0.0 else 0.0
        j = (segment + 1) % count
        result[k, 0] = points[segment, 0] + (points[j, 0] - points[segment, 0]) * part
        result[k, 1] = points[segment, 1] + (points[j, 1] - points[segment, 1]) * part
    return result


@kernel
def curvature(points: Floats) -> Floats:
    """Signed curvature at each node of a closed line, positive for a left turn.

    It is the inverse radius of the circle through the node and the nodes `CURVATURE_REACH`
    before and after it.
    """
    count = len(points)
    result = np.zeros(count)
    for i in range(count):
        a = (i - CURVATURE_REACH) % count
        c = (i + CURVATURE_REACH) % count
        abx = points[i, 0] - points[a, 0]
        aby = points[i, 1] - points[a, 1]
        acx = points[c, 0] - points[a, 0]
        acy = points[c, 1] - points[a, 1]
        bcx = points[c, 0] - points[i, 0]
        bcy = points[c, 1] - points[i, 1]
        product = math.hypot(abx, aby) * math.hypot(bcx, bcy) * math.hypot(acx, acy)
        cross = abx * acy - aby * acx
        # Three points in one place have no circle. Such a line is far too tight to drive.
        result[i] = 2.0 * cross / product if product > 1e-12 else 1e6
    return result


@kernel
def tangents(points: Floats) -> Floats:
    """Unit direction of travel at each node of a closed line."""
    count = len(points)
    result = np.empty((count, 2))
    for i in range(count):
        a = (i - 1) % count
        b = (i + 1) % count
        dx = points[b, 0] - points[a, 0]
        dy = points[b, 1] - points[a, 1]
        size = math.hypot(dx, dy)
        result[i, 0] = dx / size if size > 0.0 else 1.0
        result[i, 1] = dy / size if size > 0.0 else 0.0
    return result


@kernel
def smooth(points: Floats, sigma: float) -> Floats:
    """Smooth a closed line with a Gaussian window of `sigma` nodes."""
    count = len(points)
    reach = math.ceil(3.0 * sigma)
    weights = np.empty(2 * reach + 1)
    total = 0.0
    for k in range(-reach, reach + 1):
        weights[k + reach] = math.exp(-k * k / (2.0 * sigma * sigma))
        total += weights[k + reach]
    result = np.empty((count, 2))
    for i in range(count):
        x = 0.0
        y = 0.0
        for k in range(-reach, reach + 1):
            j = (i + k) % count
            x += points[j, 0] * weights[k + reach]
            y += points[j, 1] * weights[k + reach]
        result[i, 0] = x / total
        result[i, 1] = y / total
    return result


EASE_ROUNDS = 400
EASE_REACH = 6
"""Nodes to each side of a tight one that are moved with it."""


@kernel
def ease(points: Floats, radius: float, spacing: float) -> tuple[Floats, bool]:
    """Widen every bend of a closed line that is tighter than `radius`.

    Nodes near a tight bend are pulled towards the middle of their neighbours, round after round,
    until no bend is too tight. The flag is False if some bend is still too tight at the end.
    """
    points = resample(points, spacing, True)
    for turn in range(EASE_ROUNDS):
        count = len(points)
        tight = np.abs(curvature(points)) * radius
        pull = np.zeros(count)
        done = True
        for i in range(count):
            if tight[i] <= 1.0:
                continue
            done = False
            for k in range(-EASE_REACH, EASE_REACH + 1):
                j = (i + k) % count
                pull[j] = max(pull[j], 1.0 - abs(k) / (EASE_REACH + 1.0))
        if done:
            return points, True
        moved = np.empty((count, 2))
        for i in range(count):
            a = (i - 2) % count
            b = (i + 2) % count
            for axis in range(2):
                middle = 0.5 * (points[a, axis] + points[b, axis])
                moved[i, axis] = points[i, axis] + 0.5 * pull[i] * (middle - points[i, axis])
        # Moving nodes changes their distances, and curvature is measured on equal ones.
        points = resample(moved, spacing, True) if turn % 5 == 4 else moved
    return points, False
