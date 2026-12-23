"""Random tracks.

Two families of shapes are mixed, because each alone would teach only its own kind of bend:

- **ring**: points around a centre at random distances. Wide, open circuits.
- **maze**: the outline of a random group of cells on a grid. It has hairpins, parallel straights
  and sections that turn back into the middle, which a ring can never have.
"""

import math
from enum import IntEnum

import numpy as np
from scipy.interpolate import CubicSpline

from coldlap.compiled import Floats
from coldlap.track import geometry
from coldlap.track.model import SPACING, Track
from coldlap.track.validate import MIN_RADIUS, find_problem

ATTEMPTS = 400


class Split(IntEnum):
    """What a track is used for. The splits have separate random streams and never mix."""

    TRAIN = 1
    VALIDATION = 2
    TEST = 3
    DRAWING = 4


class GenerationError(RuntimeError):
    """No valid track was found within the allowed attempts."""


def _spline(control: Floats) -> Floats:
    """Dense points of the periodic cubic spline through control points."""
    closed = np.vstack([control, control[:1]])
    chord = np.sqrt(np.hypot(*np.diff(closed, axis=0).T))  # centripetal: no loops at tight points
    knots = np.concatenate([[0.0], np.cumsum(chord)])
    curve = CubicSpline(knots, closed, bc_type="periodic")
    along = np.linspace(0.0, knots[-1], 40 * len(control), endpoint=False)
    dense: Floats = np.asarray(curve(along), dtype=np.float64)
    return dense


def _ring(random: np.random.Generator, level: float) -> Floats:
    count = int(random.integers(5 + round(4 * level), 7 + round(13 * level), endpoint=True))
    rough = random.uniform(0.1, 0.25 + 0.55 * level)
    angle = 2.0 * math.pi * (np.arange(count) + random.uniform(-0.35, 0.35, count)) / count
    radius = 1.0 - rough * random.random(count)
    stretch = random.uniform(0.55, 1.0)
    size = random.uniform(0.75, 1.25) * (20.0 + 5.0 * count)
    return np.column_stack([radius * np.cos(angle), stretch * radius * np.sin(angle)]) * size


def _maze(random: np.random.Generator, level: float) -> Floats:
    wanted = int(random.integers(3 + round(4 * level), 4 + round(14 * level), endpoint=True))
    cells = {(0, 0)}
    steps = ((1, 0), (0, 1), (-1, 0), (0, -1))
    while len(cells) < wanted:
        ordered = sorted(cells)
        x, y = ordered[int(random.integers(len(ordered)))]
        dx, dy = steps[int(random.integers(4))]
        new = (x + dx, y + dy)
        # A new cell may touch only one old cell, which keeps the group a tree without holes.
        if new not in cells and sum((new[0] + a, new[1] + b) in cells for a, b in steps) == 1:
            cells.add(new)
    # Walk around the group with the cells on the left and take the middle of every outline edge.
    edges: dict[tuple[int, int], list[tuple[int, int]]] = {}
    for x, y in sorted(cells):
        corners = ((x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1))
        for side, (dx, dy) in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):
            if (x + dx, y + dy) not in cells:
                edges.setdefault(corners[side], []).append(corners[(side + 1) % 4])
    start = min(edges)
    here = start
    middles = []
    while True:
        after = edges[here].pop()
        middles.append(((here[0] + after[0]) / 2.0, (here[1] + after[1]) / 2.0))
        here = after
        if here == start:
            break
    control = np.array(middles) + random.normal(0.0, 0.03 + 0.07 * level, (len(middles), 2))
    size = random.uniform(16.0, 30.0) * np.array([1.0, random.uniform(0.8, 1.25)])
    outline: Floats = control * size
    return outline


def _widths(random: np.random.Generator, level: float, count: int) -> Floats:
    """A mean width with a few slow waves around the lap."""
    mean = random.uniform(3.6 - 1.2 * level, 4.4 - 0.8 * level)
    along = 2.0 * math.pi * np.arange(count) / count
    wave = np.zeros(count)
    for turns in range(1, 4):
        wave += random.uniform(0.0, 0.2 * level) * np.cos(
            turns * along + random.uniform(0.0, 2.0 * math.pi)
        )
    return np.asarray(np.clip(mean + wave, 2.2, 4.8), dtype=np.float64)


def generate(split: Split, index: int, level: float | None = None) -> Track:
    """The track with this number. The same arguments always give the same track.

    `level` between 0 and 1 sets how demanding the shapes are on average. It is drawn at random
    if it is not given. The difficulty of the result is measured and may differ from the level.
    """
    if level is not None and not 0.0 <= level <= 1.0:
        raise ValueError(f"level must be between 0 and 1, not {level}")
    random = np.random.default_rng([int(split), index])
    drawn = random.random()
    limit = drawn if level is None else level
    shape = _ring if random.random() < 0.5 else _maze
    for _ in range(ATTEMPTS):
        turned = random.uniform(0.0, 2.0 * math.pi)
        rotation = np.array(
            [[math.cos(turned), -math.sin(turned)], [math.sin(turned), math.cos(turned)]]
        )
        line = _spline(shape(random, limit) @ rotation.T)
        if random.random() < 0.5:
            line = line[::-1].copy()
        # Tight bends are widened and not rejected. Rejection would leave only simple shapes.
        points, wide_enough = geometry.ease(line, random.uniform(1.02, 2.0) * MIN_RADIUS, SPACING)
        if not wide_enough:
            continue
        points = np.roll(points, int(random.integers(len(points))), axis=0)
        track = Track.from_nodes(points, _widths(random, limit, len(points)))
        if find_problem(track) is None:
            return track
    raise GenerationError(f"no valid track for {split.name} {index} at level {limit:.2f}")
