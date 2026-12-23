"""The track as the simulator sees it."""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import NamedTuple, Self

import numpy as np

from direksiyon.compiled import Floats, Ints
from direksiyon.track import geometry

SPACING = 1.0
"""Wanted distance between two nodes of the centre line, in metres."""


@dataclass(frozen=True, eq=False)
class Track:
    """A closed centre line, sampled at equal distances, with a half-width at every node.

    A `Track` can have any shape. Only `validated` decides whether it may be driven.
    """

    points: Floats
    half_width: Floats
    spacing: float
    tangent: Floats
    curvature: Floats

    @classmethod
    def from_nodes(cls, points: Floats, half_width: Floats) -> Self:
        """Build a track from nodes that already have equal distances."""
        for array in (points, half_width):
            array.setflags(write=False)
        return cls(
            points=points,
            half_width=half_width,
            spacing=geometry.length(points, True) / len(points),
            tangent=geometry.tangents(points),
            curvature=geometry.curvature(points),
        )

    @classmethod
    def from_line(cls, line: Floats, half_width: float) -> Self:
        """Resample any closed line and give it a constant width."""
        points = geometry.resample(np.asarray(line, dtype=np.float64), SPACING, True)
        return cls.from_nodes(points, np.full(len(points), half_width))

    def __len__(self) -> int:
        return len(self.points)

    @property
    def length(self) -> float:
        return self.spacing * len(self.points)

    @property
    def difficulty(self) -> float:
        """Total turning in radians, weighted by how narrow the road is.

        A wide oval has about 6. Every bend and every metre of extra length with bends adds to it,
        and so does a road narrower than 3 m to each side.
        """
        return float(np.sum(np.abs(self.curvature) * 3.0 / self.half_width) * self.spacing)

    def mirrored(self) -> "Track":
        """The same track, reflected at the x axis."""
        return Track.from_nodes(self.points * np.array([1.0, -1.0]), self.half_width.copy())


class TrackArrays(NamedTuple):
    """Many tracks behind each other in flat arrays, for compiled code."""

    first: Ints
    nodes: Ints
    spacing: Floats
    x: Floats
    y: Floats
    tx: Floats
    ty: Floats
    curvature: Floats
    half_width: Floats


class TrackSet:
    """Tracks that a batch of cars can drive on."""

    def __init__(self, tracks: Sequence[Track]) -> None:
        if not tracks:
            raise ValueError("a track set needs at least one track")
        self.tracks = tuple(tracks)
        count = np.array([len(track) for track in tracks], dtype=np.int64)
        points = np.concatenate([track.points for track in tracks])
        tangent = np.concatenate([track.tangent for track in tracks])
        self.length = np.array([track.length for track in tracks])
        self.arrays = TrackArrays(
            first=np.concatenate([np.zeros(1, dtype=np.int64), np.cumsum(count)[:-1]]),
            nodes=count,
            spacing=np.array([track.spacing for track in tracks]),
            x=points[:, 0].copy(),
            y=points[:, 1].copy(),
            tx=tangent[:, 0].copy(),
            ty=tangent[:, 1].copy(),
            curvature=np.concatenate([track.curvature for track in tracks]),
            half_width=np.concatenate([track.half_width for track in tracks]),
        )

    def __len__(self) -> int:
        return len(self.tracks)
