"""Many cars on many tracks, stepped together."""

import math
from dataclasses import dataclass

import numpy as np

from direksiyon.compiled import Flags, Floats, Ints, parallel_kernel, prange
from direksiyon.sim import road, vehicle
from direksiyon.track.model import TrackArrays, TrackSet


@parallel_kernel
def _place(
    tracks: TrackArrays,
    cars: Ints,
    track: Ints,
    node: Ints,
    state: Floats,
    segment: Ints,
    progress: Floats,
    offset: Floats,
    failed: Flags,
) -> None:
    for c in prange(len(cars)):
        car = cars[c]
        at = tracks.first[track[car]] + node[c]
        state[car, :] = 0.0
        state[car, vehicle.X] = tracks.x[at]
        state[car, vehicle.Y] = tracks.y[at]
        state[car, vehicle.HEADING] = math.atan2(tracks.ty[at], tracks.tx[at])
        segment[car] = node[c]
        progress[car] = 0.0
        offset[car] = 0.0
        failed[car] = False


@parallel_kernel
def _advance(
    tracks: TrackArrays,
    track: Ints,
    state: Floats,
    segment: Ints,
    passed: Floats,
    progress: Floats,
    offset: Floats,
    failed: Flags,
    actions: Floats,
    repeats: int,
) -> None:
    for car in prange(len(track)):
        for _ in range(repeats):
            if failed[car]:
                break
            on = track[car]
            nodes = tracks.nodes[on]
            vehicle.step_vehicle(state[car], actions[car, 0], actions[car, 1], vehicle.TIME_STEP)
            before = segment[car]
            now, part, away = road.locate(
                tracks,
                on,
                state[car, vehicle.X],
                state[car, vehicle.Y],
                before,
                road.SEARCH_BACK,
                road.SEARCH_AHEAD,
            )
            moved = now - before
            if moved > nodes // 2:
                moved -= nodes
            elif moved < -(nodes // 2):
                moved += nodes
            progress[car] += (moved + part - passed[car]) * tracks.spacing[on]
            segment[car] = now
            passed[car] = part
            offset[car] = away
            edge = road.half_width_at(tracks, on, now, part)
            failed[car] = abs(away) + vehicle.HALF_WIDTH > edge


@parallel_kernel
def _sense(tracks: TrackArrays, track: Ints, state: Floats, segment: Ints, out: Floats) -> None:
    for car in prange(len(track)):
        road.sense(
            tracks,
            track[car],
            state[car, vehicle.X],
            state[car, vehicle.Y],
            state[car, vehicle.HEADING],
            segment[car],
            out[car],
        )


@dataclass(eq=False)
class Fleet:
    """Cars on tracks. All arrays have one row per car.

    A car fails when one of its sides crosses the edge of the road. It then stays where it is
    until `place` puts it on a new start, and is never moved back quietly.
    """

    tracks: TrackSet
    track: Ints
    state: Floats
    segment: Ints
    passed: Floats
    progress: Floats
    """Metres driven along the centre line since the start. Driving backwards lowers it."""
    offset: Floats
    failed: Flags

    @classmethod
    def standing(cls, tracks: TrackSet, track: Ints, node: Ints | None = None) -> "Fleet":
        """Cars at rest on the centre line, at node 0 or at the given nodes."""
        cars = len(track)
        fleet = cls(
            tracks=tracks,
            track=np.array(track, dtype=np.int64),
            state=np.zeros((cars, vehicle.STATE_SIZE)),
            segment=np.zeros(cars, dtype=np.int64),
            passed=np.zeros(cars),
            progress=np.zeros(cars),
            offset=np.zeros(cars),
            failed=np.zeros(cars, dtype=np.bool_),
        )
        everyone = np.arange(cars, dtype=np.int64)
        fleet.place(everyone, fleet.track, np.zeros(cars, dtype=np.int64) if node is None else node)
        return fleet

    def __len__(self) -> int:
        return len(self.track)

    def place(self, cars: Ints, track: Ints, node: Ints) -> None:
        """Put some cars at rest on the centre line of their tracks."""
        if ((track < 0) | (track >= len(self.tracks))).any():
            raise IndexError("a car was placed on a track that does not exist")
        if ((node < 0) | (node >= self.tracks.arrays.nodes[track])).any():
            raise IndexError("a car was placed on a node that does not exist")
        self.track[cars] = track
        self.passed[cars] = 0.0
        _place(
            self.tracks.arrays,
            cars,
            self.track,
            node,
            self.state,
            self.segment,
            self.progress,
            self.offset,
            self.failed,
        )

    def advance(self, actions: Floats, repeats: int = 1) -> None:
        """Hold the actions for a number of time steps."""
        if actions.shape != (len(self), 2):
            raise ValueError(f"expected actions of shape {(len(self), 2)}, not {actions.shape}")
        if not np.isfinite(actions).all():
            raise ValueError("an action is not a finite number")
        _advance(
            self.tracks.arrays,
            self.track,
            self.state,
            self.segment,
            self.passed,
            self.progress,
            self.offset,
            self.failed,
            actions,
            repeats,
        )

    def sense(self, out: Floats) -> None:
        """Write the sensor values of every car into `out`."""
        if out.shape != (len(self), road.SENSORS):
            raise ValueError(f"expected an array of shape {(len(self), road.SENSORS)}")
        _sense(self.tracks.arrays, self.track, self.state, self.segment, out)
