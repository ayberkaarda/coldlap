"""What several policies do on one fixed set of tracks."""

import itertools
import math
from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np
from pydantic import BaseModel, ConfigDict

from coldlap import provenance
from coldlap.compiled import Flags, Floats
from coldlap.evaluate.laps import Driver, Laps, drive_laps
from coldlap.track import TrackSet

BANDS = (0.0, 6.0, 9.0, 14.0, math.inf)
"""Borders of the difficulty bands. An oval has about 5."""


class Frozen(BaseModel):
    """A stored result."""

    model_config = ConfigDict(frozen=True, extra="forbid")


class Spread(Frozen):
    """Median, lowest and highest value over the seeds."""

    median: float | None
    lowest: float | None
    highest: float | None

    @classmethod
    def of(cls, values: Sequence[float]) -> "Spread":
        known = [value for value in values if not math.isnan(value)]
        if not known:
            return cls(median=None, lowest=None, highest=None)
        return cls(median=float(np.median(known)), lowest=min(known), highest=max(known))


class Group(Frozen):
    """Results on a group of tracks."""

    name: str
    tracks: int
    finishing_rate: Spread
    lap_gap: Spread
    """Median over the finished laps of lap time / reference time - 1."""
    distance_to_failure: Spread
    """Median metres until the car left the road, on the tracks where it did."""


class Failure(Frozen):
    """A lap that ended early."""

    seed: int
    track: int
    metres: float
    x: float
    y: float
    left_road: bool
    """False if the time ran out."""


class Study(Frozen):
    """Everything that is published about a group of policies on one set of tracks."""

    name: str
    tracks: str
    seeds: tuple[int, ...]
    decisions: int
    all: Group
    bands: tuple[Group, ...]
    failures: tuple[Failure, ...]
    lap_times: tuple[tuple[float | None, ...], ...]
    """Seconds per seed and track, or None for a lap that was not finished."""
    policy_origins: tuple[provenance.Provenance, ...]
    origin: provenance.Provenance


@dataclass(frozen=True)
class Entry:
    """One policy that takes part in a study."""

    seed: int
    driver: Driver
    origin: provenance.Provenance


def lap_gaps(laps: Laps, reference: Floats | None) -> Floats:
    """Lap time divided by the reference time, minus one. NaN where either is missing."""
    if reference is None:
        return np.full(len(laps.time), np.nan)
    return np.asarray(laps.time / reference - 1.0)


def _median(values: Floats) -> float:
    known = values[~np.isnan(values)]
    return float(np.median(known)) if len(known) else math.nan


def _group(name: str, chosen: Flags, laps: Sequence[Laps], reference: Floats | None) -> Group:
    return Group(
        name=name,
        tracks=int(chosen.sum()),
        finishing_rate=Spread.of([float(one.finished[chosen].mean()) for one in laps]),
        lap_gap=Spread.of([_median(lap_gaps(one, reference)[chosen]) for one in laps]),
        distance_to_failure=Spread.of([_median(one.distance[chosen & one.failed]) for one in laps]),
    )


def run_study(
    name: str,
    set_name: str,
    tracks: TrackSet,
    entries: Sequence[Entry],
    decisions: int,
    reference: Floats | None,
) -> Study:
    """Drive every track with every policy and summarise the laps."""
    if reference is not None and len(reference) != len(tracks):
        raise ValueError(f"{len(reference)} reference times for {len(tracks)} tracks")
    origin = provenance.collect()
    laps = [drive_laps(tracks, entry.driver) for entry in entries]
    difficulty = np.array([track.difficulty for track in tracks.tracks])
    bands = []
    for low, high in itertools.pairwise(BANDS):
        chosen = (difficulty >= low) & (difficulty < high)
        if chosen.any():
            label = f"{low:.0f} to {high:.0f}" if math.isfinite(high) else f"{low:.0f} and more"
            bands.append(_group(label, chosen, laps, reference))
    failures = [
        Failure(
            seed=entry.seed,
            track=int(index),
            metres=round(float(one.distance[index]), 1),
            x=round(float(one.place[index, 0]), 2),
            y=round(float(one.place[index, 1]), 2),
            left_road=bool(one.failed[index]),
        )
        for entry, one in zip(entries, laps, strict=True)
        for index in np.flatnonzero(~one.finished)
    ]
    return Study(
        name=name,
        tracks=set_name,
        seeds=tuple(entry.seed for entry in entries),
        decisions=decisions,
        all=_group("all", np.ones(len(tracks), dtype=np.bool_), laps, reference),
        bands=tuple(bands),
        failures=tuple(failures),
        lap_times=tuple(
            tuple(None if math.isnan(t) else round(float(t), 3) for t in one.time) for one in laps
        ),
        policy_origins=tuple(entry.origin for entry in entries),
        origin=origin,
    )


def _shown(spread: Spread, style: str) -> str:
    if spread.median is None or spread.lowest is None or spread.highest is None:
        return "-"
    if spread.lowest == spread.highest:
        return format(spread.median, style)
    low, high = format(spread.lowest, style), format(spread.highest, style)
    return f"{spread.median:{style}} ({low} to {high})"


def table(studies: Sequence[Study]) -> str:
    """Studies as a Markdown table: median over the seeds, lowest and highest in brackets."""
    rows = [
        "| | Difficulty | Tracks | Finished | Slower than the reference | Metres until failure |",
        "|---|---|---|---|---|---|",
    ]
    for study in studies:
        for group in (study.all, *study.bands):
            cells = (
                study.name,
                group.name,
                str(group.tracks),
                _shown(group.finishing_rate, ".1%"),
                _shown(group.lap_gap, ".1%"),
                _shown(group.distance_to_failure, ".0f"),
            )
            rows.append(f"| {' | '.join(cells)} |")
    return "\n".join(rows)
