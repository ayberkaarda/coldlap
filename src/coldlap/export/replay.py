"""A track with one recorded lap, as a compact binary file for the playground.

Little-endian: `CLRP`, version (u16), ending (u16), nodes (u32), moments (u32), decisions of the
training (f64), interval in seconds (f32), time in seconds (f32), then as f32 the points of the
centre line, the half-widths, and eight numbers per moment.
"""

import struct
from pathlib import Path

import numpy as np

from coldlap.compiled import Floats
from coldlap.evaluate.laps import Driver, drive_laps
from coldlap.learn.driving import DECISION_TIME
from coldlap.sim import vehicle as car
from coldlap.sim.batch import Fleet
from coldlap.track import Track, TrackSet

HEADER = struct.Struct("<4sHHIIdff")
VERSION = 1
FINISHED, LEFT_ROAD, OUT_OF_TIME = range(3)
COLUMNS = ("x", "y", "heading", "speed", "steer", "pedal", "slip", "progress")


def record_lap(track: Track, driver: Driver) -> tuple[Floats, int, float]:
    """Drive one lap. Returns a row of `COLUMNS` per decision, how it ended, and its time."""
    rows: list[Floats] = []

    def recorded(fleet: Fleet) -> Floats:
        action = np.asarray(driver(fleet))
        state = fleet.state[0, [car.X, car.Y, car.HEADING, car.SPEED, car.STEER]]
        rows.append(np.array([*state, action[0, 1], fleet.state[0, car.SLIP], fleet.progress[0]]))
        return action

    laps = drive_laps(TrackSet([track]), recorded)
    ending = FINISHED if laps.finished[0] else LEFT_ROAD if laps.failed[0] else OUT_OF_TIME
    time = float(laps.time[0]) if laps.finished[0] else len(rows) * DECISION_TIME
    # The place where the lap ended belongs to the picture, but no decision was made there.
    last = rows[-1].copy()
    last[:2] = laps.place[0]
    last[-1] = laps.distance[0]
    return np.array([*rows, last]), ending, time


def write_replay(path: Path, track: Track, driver: Driver, decisions: int) -> float:
    """Drive a lap and store it with its track. Returns the time of the lap."""
    data, ending, time = record_lap(track, driver)
    header = HEADER.pack(
        b"CLRP", VERSION, ending, len(track), len(data), decisions, DECISION_TIME, time
    )
    body = np.concatenate([track.points.ravel(), track.half_width, data.ravel()])
    path.write_bytes(header + body.astype("<f4").tobytes())
    return time
