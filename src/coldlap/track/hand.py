"""A model of a hand that draws a track.

No person drew these lines. The model imitates what makes hand drawings different from generated
tracks: a slow drift, a fast tremor, corners that are cut or too sharp, points at uneven
distances, and ends that miss each other or overlap.
"""

import math

import numpy as np

from coldlap.compiled import Floats
from coldlap.track import geometry
from coldlap.track.drawing import repair
from coldlap.track.generate import Split, generate

FINE = 0.5


def _drift(random: np.random.Generator, count: int, reach: float, size: float) -> Floats:
    """Smooth random displacements. `reach` is their typical length along the line, in metres."""
    knots = max(4, math.ceil(count * FINE / reach))
    values = random.normal(0.0, size, (knots, 2))
    place = np.linspace(0.0, knots - 1.0, count)
    return np.column_stack([np.interp(place, np.arange(knots), values[:, axis]) for axis in (0, 1)])


def draw(index: int) -> Floats:
    """The stroke with this number, in metres."""
    random = np.random.default_rng([int(Split.DRAWING), index, 1])
    wanted = generate(Split.DRAWING, index, random.uniform(0.2, 1.0)).points
    # The hand aims at a few points of the shape and rounds between them more or less well.
    aims = geometry.resample(wanted, random.uniform(6.0, 14.0), True)
    line = geometry.resample(aims, FINE, True)
    line = geometry.smooth(line, random.uniform(1.0, 8.0))
    count = len(line)

    overlap = round(random.uniform(-10.0, 12.0) / FINE)
    line = line[np.arange(count + overlap) % count]
    line = line + _drift(random, len(line), 18.0, random.uniform(0.2, 0.9))
    line = line + _drift(random, len(line), 1.5, random.uniform(0.02, 0.15))

    # A pointer reports its place at equal times. A fast hand leaves fewer points.
    pace = 1.0 + 0.7 * _drift(random, len(line), 25.0, 0.5)[:, 0].clip(-1.0, 1.0)
    along = np.cumsum(pace) * FINE
    seen = np.arange(along[0], along[-1], random.uniform(1.0, 2.5))
    return np.column_stack([np.interp(seen, along, line[:, axis]) for axis in (0, 1)])


def drawings(count: int) -> tuple[list[Floats], int]:
    """The first strokes that can be repaired, and how many were refused before that."""
    accepted: list[Floats] = []
    index = 0
    while len(accepted) < count:
        stroke = draw(index)
        if repair(stroke).track is not None:
            accepted.append(stroke)
        index += 1
    return accepted, index - count
