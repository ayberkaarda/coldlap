"""Reference laps for a whole set of tracks."""

from collections.abc import Callable, Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from functools import partial

import numba
import numpy as np
from pydantic import BaseModel, ConfigDict

from coldlap import provenance
from coldlap.evaluate.laps import drive_laps
from coldlap.reference.drivers import tracking_driver
from coldlap.reference.optimal import Margins, Plan, SolverError, plan_lap
from coldlap.track import Track, TrackSet
from coldlap.track.generate import Split, generate

ATTEMPTS = (
    Margins(grip=0.99, edge=0.05),
    Margins(grip=0.98, edge=0.10),
    Margins(grip=0.96, edge=0.20),
    Margins(grip=0.93, edge=0.30),
    Margins(grip=0.88, edge=0.45),
)
"""Tried in this order until the simulator accepts the lap. Later ones are safer and slower."""


@dataclass(frozen=True, eq=False)
class Reference:
    """A lap that was planned and then really driven."""

    plan: Plan
    margins: Margins
    time: float
    """Seconds in the simulator, not in the plan."""
    unsolved: int
    """Attempts in which the solver did not converge."""
    rejected: int
    """Attempts whose plan left the road in the simulator."""


@dataclass(frozen=True)
class NoReference:
    """No attempt gave a lap that the simulator accepts."""

    unsolved: int
    rejected: int


def compute_reference(track: Track) -> Reference | NoReference:
    """Plan and drive laps with growing margins until one is finished."""
    unsolved = rejected = 0
    alone = TrackSet([track])
    for margins in ATTEMPTS:
        try:
            plan = plan_lap(track, margins)
        except SolverError:
            unsolved += 1
            continue
        laps = drive_laps(alone, tracking_driver([plan]))
        if laps.finished[0]:
            return Reference(plan, margins, float(laps.time[0]), unsolved, rejected)
        rejected += 1
    return NoReference(unsolved, rejected)


class ReferenceTimes(BaseModel):
    """Reference lap times of the first tracks of a split, for the evaluation."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    split: str
    times: tuple[float | None, ...]
    """Seconds per track, or None where no reference was found."""
    attempts: tuple[int, ...]
    """Attempts per track, including the successful one."""
    unsolved: int
    rejected: int
    origin: provenance.Provenance

    def array(self) -> np.ndarray[tuple[int], np.dtype[np.float64]]:
        """Times with NaN where there is no reference."""
        return np.array([np.nan if t is None else t for t in self.times])


def _numbered(split: Split, index: int) -> tuple[float | None, int, int]:
    result = compute_reference(generate(split, index))
    time = result.time if isinstance(result, Reference) else None
    return time, result.unsolved, result.rejected


def _one_thread() -> None:
    numba.set_num_threads(1)


def reference_times(
    split: Split, count: int, workers: int, report: Callable[[int], None]
) -> ReferenceTimes:
    """Compute references for the tracks 0 to `count` - 1."""
    origin = provenance.collect()
    rows: list[tuple[float | None, int, int]] = []
    with ProcessPoolExecutor(workers, initializer=_one_thread) as pool:
        for row in pool.map(partial(_numbered, split), range(count)):
            rows.append(row)
            report(len(rows))
    return _collected(split, rows, origin)


def _collected(
    split: Split, rows: Sequence[tuple[float | None, int, int]], origin: provenance.Provenance
) -> ReferenceTimes:
    return ReferenceTimes(
        split=split.name.lower(),
        times=tuple(None if time is None else round(time, 4) for time, _, _ in rows),
        attempts=tuple(
            unsolved + rejected + (time is not None) for time, unsolved, rejected in rows
        ),
        unsolved=sum(row[1] for row in rows),
        rejected=sum(row[2] for row in rows),
        origin=origin,
    )
