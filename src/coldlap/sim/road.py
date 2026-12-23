"""Where a car is on its road, and what its sensors see.

Positions along the road are found from the previous one, so the cost does not depend on the
length of the track. The playground has a TypeScript version of this file.
"""

import math

import numpy as np

from coldlap.compiled import Floats, kernel
from coldlap.track.model import TrackArrays

SEARCH_BACK = 3
SEARCH_AHEAD = 5
"""Segments that are searched for the nearest one. A car moves less than one per step."""

TIE = 1e-12
"""Square metres by which a segment has to be nearer than the ones before it.

On the outside of a bend, the nearest point is often a node, which belongs to two segments. Without
a margin, rounding would choose one of them, and differently on each system.
"""

RAY_ANGLES = np.radians(np.array([-90.0, -60.0, -35.0, -15.0, 0.0, 15.0, 35.0, 60.0, 90.0]))
RAY_COS = np.cos(RAY_ANGLES)
RAY_SIN = np.sin(RAY_ANGLES)
RAY_RANGE = 40.0
RAY_BACK = 5
RAY_AHEAD = 42
"""Edge segments around the car that a ray can hit."""

CURVE_WINDOWS = np.array([0, 3, 7, 12, 18, 25, 33, 42, 52], dtype=np.int64)
"""Borders of the stretches ahead, in nodes. Each reports its sharpest bend."""
WIDTH_AHEAD = np.array([5, 15, 30], dtype=np.int64)

RAYS = len(RAY_ANGLES)
CURVES = len(CURVE_WINDOWS) - 1
WIDTHS = len(WIDTH_AHEAD)
SENSORS = RAYS + CURVES + WIDTHS


@kernel
def locate(
    tracks: TrackArrays, track: int, x: float, y: float, segment: int, back: int, ahead: int
) -> tuple[int, float, float]:
    """The nearest segment of the centre line, the part of it that is passed, and the offset.

    The offset is positive to the left of the centre line.
    """
    first = tracks.first[track]
    nodes = tracks.nodes[track]
    nearest = math.inf
    found = segment
    passed = 0.0
    offset = 0.0
    for k in range(-back, ahead + 1):
        i = (segment + k) % nodes
        a = first + i
        b = first + (i + 1) % nodes
        ex = tracks.x[b] - tracks.x[a]
        ey = tracks.y[b] - tracks.y[a]
        px = x - tracks.x[a]
        py = y - tracks.y[a]
        size2 = ex * ex + ey * ey
        part = min(1.0, max(0.0, (px * ex + py * ey) / size2))
        dx = px - part * ex
        dy = py - part * ey
        distance2 = dx * dx + dy * dy
        if distance2 < nearest - TIE:
            nearest = distance2
            found = i
            passed = part
            offset = math.copysign(math.sqrt(distance2), ex * py - ey * px)
    return found, passed, offset


@kernel
def half_width_at(tracks: TrackArrays, track: int, segment: int, passed: float) -> float:
    """Half-width of the road at a place between two nodes."""
    first = tracks.first[track]
    a = tracks.half_width[first + segment]
    b = tracks.half_width[first + (segment + 1) % tracks.nodes[track]]
    return float(a + (b - a) * passed)


@kernel
def sense(
    tracks: TrackArrays,
    track: int,
    x: float,
    y: float,
    heading: float,
    segment: int,
    out: Floats,
) -> None:
    """Fill `out` with distances to the edge, sharpest curvatures ahead and widths ahead.

    Distances are in metres, at most `RAY_RANGE`. Only the edge of the stretch of road around the
    car can be hit, so another part of the track that passes nearby stays invisible.
    """
    first = tracks.first[track]
    nodes = tracks.nodes[track]
    ahead_x = math.cos(heading)
    ahead_y = math.sin(heading)
    for r in range(RAYS):
        out[r] = RAY_RANGE

    for side in (1.0, -1.0):
        node = first + (segment - RAY_BACK) % nodes
        width = side * tracks.half_width[node]
        # Edge points in the frame of the car: u ahead, v to the left.
        px = tracks.x[node] - tracks.ty[node] * width - x
        py = tracks.y[node] + tracks.tx[node] * width - y
        u0 = px * ahead_x + py * ahead_y
        v0 = py * ahead_x - px * ahead_y
        for k in range(-RAY_BACK + 1, RAY_AHEAD + 1):
            node = first + (segment + k) % nodes
            width = side * tracks.half_width[node]
            px = tracks.x[node] - tracks.ty[node] * width - x
            py = tracks.y[node] + tracks.tx[node] * width - y
            u1 = px * ahead_x + py * ahead_y
            v1 = py * ahead_x - px * ahead_y
            for r in range(RAYS):
                # Signed distances of both ends from the line of the ray.
                d0 = v0 * RAY_COS[r] - u0 * RAY_SIN[r]
                d1 = v1 * RAY_COS[r] - u1 * RAY_SIN[r]
                if (d0 < 0.0) == (d1 < 0.0):
                    continue
                part = d0 / (d0 - d1)
                u = u0 + (u1 - u0) * part
                v = v0 + (v1 - v0) * part
                distance = u * RAY_COS[r] + v * RAY_SIN[r]
                if 0.0 <= distance < out[r]:
                    out[r] = distance
            u0 = u1
            v0 = v1

    for c in range(CURVES):
        sharpest = 0.0
        for k in range(CURVE_WINDOWS[c], CURVE_WINDOWS[c + 1]):
            value = tracks.curvature[first + (segment + 1 + k) % nodes]
            if abs(value) > abs(sharpest):
                sharpest = value
        out[RAYS + c] = sharpest
    for w in range(WIDTHS):
        out[RAYS + CURVES + w] = tracks.half_width[first + (segment + WIDTH_AHEAD[w]) % nodes]
