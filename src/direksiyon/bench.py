"""How fast the simulator steps cars."""

import time

import numba
import numpy as np
from pydantic import BaseModel, ConfigDict

from direksiyon import provenance
from direksiyon.sim import road
from direksiyon.sim.batch import Fleet
from direksiyon.track import TrackSet
from direksiyon.track.generate import Split, generate


class SimulatorSpeed(BaseModel):
    """Car steps per second. One step is one time step of the physics with all sensors."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    threads: int
    cars: int
    tracks: int
    seconds: float
    steps_per_second: float
    origin: provenance.Provenance


def simulator_speed(threads: int, seconds: float, cars: int = 4096) -> SimulatorSpeed:
    """Step cars with random actions on random tracks for a while.

    Cars that fail start again, and the time for that is included.
    """
    random = np.random.default_rng(0)
    tracks = TrackSet([generate(Split.TRAIN, i) for i in range(256)])
    track = random.integers(len(tracks), size=cars)
    fleet = Fleet.standing(tracks, track, random.integers(tracks.arrays.nodes[track]))
    actions = np.column_stack([random.uniform(-0.2, 0.2, cars), random.uniform(-0.2, 0.4, cars)])
    sensors = np.empty((cars, road.SENSORS))
    before = numba.get_num_threads()
    numba.set_num_threads(threads)
    try:
        fleet.advance(actions)  # The first call compiles or loads the code.
        fleet.sense(sensors)
        steps = 0
        start = time.perf_counter()
        while (passed := time.perf_counter() - start) < seconds:
            fleet.advance(actions)
            fleet.sense(sensors)
            steps += cars
            failed = np.flatnonzero(fleet.failed)
            fleet.place(failed, fleet.track[failed], np.zeros(len(failed), dtype=np.int64))
    finally:
        numba.set_num_threads(before)
    return SimulatorSpeed(
        threads=threads,
        cars=cars,
        tracks=len(tracks),
        seconds=passed,
        steps_per_second=steps / passed,
        origin=provenance.collect(),
    )
