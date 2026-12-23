"""One lap per track, from a standing start on the centre line."""

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from direksiyon.compiled import Flags, Floats, Ints
from direksiyon.learn.driving import ACTION_REPEAT
from direksiyon.sim import observation, vehicle
from direksiyon.sim.batch import Fleet
from direksiyon.track import TrackSet

type Driver = Callable[[Floats], Floats]
"""Maps observations, one row per car, to actions between -1 and 1."""

SLOWEST = 3.0
"""Mean speed in m/s below which a lap counts as not finished."""


@dataclass(frozen=True, eq=False)
class Laps:
    """The outcome per track."""

    finished: Flags
    time: Floats
    """Seconds until the lap was complete. Not a number if it never was."""
    distance: Floats
    """Metres driven until the finish, the failure or the time limit."""
    failed: Flags
    """The car left the road. Neither finished nor failed means that the time ran out."""
    place: Floats
    """Position (x, y) at the end."""

    @property
    def finishing_rate(self) -> float:
        return float(self.finished.mean())


def drive_laps(tracks: TrackSet, driver: Driver) -> Laps:
    """Let one car per track drive until it has finished, failed or run out of time."""
    cars: Ints = np.arange(len(tracks), dtype=np.int64)
    fleet = Fleet.standing(tracks, cars)
    seen = np.empty((len(cars), observation.SIZE))
    finished = np.zeros(len(cars), dtype=np.bool_)
    time = np.full(len(cars), np.nan)
    limit = tracks.length / SLOWEST + 10.0
    place = np.zeros((len(cars), 2))
    distance = np.zeros(len(cars))
    running = np.ones(len(cars), dtype=np.bool_)
    now = 0.0
    while running.any():
        observation.observe(fleet, seen)
        actions = np.asarray(driver(seen), dtype=np.float64)
        for _ in range(ACTION_REPEAT):
            before = fleet.progress.copy()
            fleet.advance(actions)
            # The moment of crossing the line, between two time steps.
            crossed = running & ~fleet.failed & (fleet.progress >= tracks.length)
            part = (tracks.length - before)[crossed] / (fleet.progress - before)[crossed]
            time[crossed] = now + part * vehicle.TIME_STEP
            now += vehicle.TIME_STEP
            finished |= crossed
            over = running & (crossed | fleet.failed | (now >= limit))
            place[over] = fleet.state[over][:, [vehicle.X, vehicle.Y]]
            distance[over] = np.minimum(fleet.progress, tracks.length)[over]
            running &= ~over
    return Laps(finished, time, distance, fleet.failed & ~finished, place)
