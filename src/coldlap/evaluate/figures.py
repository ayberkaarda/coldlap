"""Figures for the documentation, as plain SVG files on their own light background."""

import math
from collections import Counter
from collections.abc import Sequence
from html import escape
from pathlib import Path

import numpy as np

from coldlap.compiled import Floats
from coldlap.evaluate.study import Failure, Study
from coldlap.track import Track

SURFACE, INK, MUTED, FAINT, ACCENT = "#fcfcfb", "#1b222b", "#5c6570", "#d5dadd", "#c4261e"
FONT = "font-family='system-ui, sans-serif'"


def _text(
    x: float, y: float, content: str, colour: str = INK, anchor: str = "start", size: int = 13
) -> str:
    return (
        f"<text x='{x:.1f}' y='{y:.1f}' fill='{colour}' text-anchor='{anchor}' "
        f"font-size='{size}'>{escape(content)}</text>"
    )


def _line(points: Floats, colour: str, width: float, closed: bool = False) -> str:
    path = "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in points) + ("Z" if closed else "")
    return (
        f"<path d='{path}' fill='none' stroke='{colour}' stroke-width='{width:.1f}' "
        "stroke-linejoin='round' stroke-linecap='round'/>"
    )


def _picture(width: int, height: int, title: str, parts: Sequence[str]) -> str:
    return (
        f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 {width} {height}' width='{width}' "
        f"height='{height}' role='img' {FONT}><title>{escape(title)}</title>"
        f"<rect width='{width}' height='{height}' fill='{SURFACE}'/>{''.join(parts)}</svg>\n"
    )


def read_curve(folder: Path) -> Floats:
    """Rows of (minutes, decisions, finishing rate on validation tracks) from the log of a run."""
    from tensorboard.backend.event_processing.event_accumulator import (  # noqa: PLC0415 - slow
        EventAccumulator,
    )

    log = EventAccumulator(str(folder))
    log.Reload()
    minutes = {event.step: event.value for event in log.Scalars("driving/minutes")}
    rates = log.Scalars("validation/finishing_rate")
    return np.array([[minutes[e.step], e.step, e.value] for e in rates], dtype=np.float64)


def learning_curves(curves: Sequence[Floats]) -> str:
    """Finishing rate over decisions: every seed as a thin line and their median as a thick one."""
    if len({len(curve) for curve in curves}) != 1:
        raise ValueError("the runs were not checked at the same moments")
    width, height, left, right, top, bottom = 720, 380, 56, 70, 62, 46
    steps = curves[0][:, 1]
    rates = np.array([curve[:, 2] for curve in curves])

    def placed(values: Floats) -> Floats:
        x = left + steps / steps[-1] * (width - left - right)
        y = height - bottom - values * (height - top - bottom)
        return np.column_stack([x, y])

    hours = np.median([curve[-1, 0] for curve in curves]) / 60.0
    parts = [
        _text(left, 24, "Unseen validation tracks finished during training", size=16),
        _text(left, 44, f"{len(curves)} seeds in grey, their median in red", MUTED),
    ]
    for share in (0.0, 0.25, 0.5, 0.75, 1.0):
        y = height - bottom - share * (height - top - bottom)
        parts.append(_line(np.array([[left, y], [width - right, y]]), FAINT, 1.0))
        parts.append(_text(left - 8, y + 4, f"{share:.0%}", MUTED, "end"))
    millions = steps[-1] / 1e6
    for part in (0.0, 0.25, 0.5, 0.75, 1.0):
        x = left + part * (width - left - right)
        parts.append(_text(x, height - bottom + 20, f"{part * millions:.0f} M", MUTED, "middle"))
    label = f"decisions of all cars, {hours:.1f} hours per seed"
    parts.append(_text((left + width - right) / 2, height - 8, label, MUTED, "middle"))
    parts.extend(_line(placed(row), "#9aa3ab", 1.2) for row in rates)
    middle = placed(np.median(rates, axis=0))
    parts.append(_line(middle, ACCENT, 2.5))
    last = float(np.median(rates[:, -1]))
    parts.append(_text(middle[-1, 0] + 8, middle[-1, 1] + 4, f"{last:.1%}"))
    return _picture(width, height, "Finishing rate during training", parts)


def worst_tracks(study: Study, count: int) -> list[tuple[int, list[Failure]]]:
    """The tracks on which most seeds failed. The lower number comes first among equals."""
    failed = Counter(failure.track for failure in study.failures)
    chosen = sorted(failed, key=lambda track: (-failed[track], track))[:count]
    return [(track, [f for f in study.failures if f.track == track]) for track in chosen]


def failure_gallery(study: Study, tracks: Sequence[Track], count: int = 12) -> str:
    """Small maps of the worst tracks, with a cross where each policy left the road."""
    columns, cell, head = 4, 210, 66
    worst = worst_tracks(study, count)
    rows = max(1, math.ceil(len(worst) / columns))
    seeds, failed = len(study.seeds), len({failure.track for failure in study.failures})
    parts = [
        _text(
            16, 26, f"The {len(worst)} tracks on which most of the {seeds} policies fail", size=16
        ),
        _text(
            16,
            47,
            f"A cross marks where a car left the road, a dot the start. "
            f"At least one policy fails on {failed} of {len(tracks)} tracks.",
            MUTED,
        ),
    ]
    for number, (index, failures) in enumerate(worst):
        track = tracks[index]
        low = track.points.min(axis=0)
        scale = (cell - 60) / float((track.points.max(axis=0) - low).max())
        corner = np.array([16 + number % columns * cell, head + number // columns * (cell + 14)])

        def placed(
            points: Floats, low: Floats = low, scale: float = scale, corner: Floats = corner
        ) -> Floats:
            sideways = np.array([scale, -scale])
            return np.asarray(corner + [6, cell - 48] + (points - low) * sideways)

        radius = 1.0 / float(np.abs(track.curvature).max())
        width = max(3.0, 2.0 * float(track.half_width.mean()) * scale)
        parts.append(_line(placed(track.points), "#aeb6bc", width, closed=True))
        x, y = placed(track.points[:1])[0]
        parts.append(f"<circle cx='{x:.1f}' cy='{y:.1f}' r='4' fill='{INK}'/>")
        for failure in failures:
            x, y = placed(np.array([[failure.x, failure.y]]))[0]
            cross = f"M{x - 5:.1f} {y - 5:.1f}l10 10m0 -10l-10 10"
            parts.append(f"<path d='{cross}' stroke='{SURFACE}' stroke-width='5'/>")
            parts.append(f"<path d='{cross}' stroke='{ACCENT}' stroke-width='2.5'/>")
        parts.append(
            _text(corner[0], corner[1] + cell - 22, f"Track {index}: {len(failures)} of {seeds}")
        )
        facts = f"{track.length:.0f} m, tightest radius {radius:.1f} m"
        parts.append(_text(corner[0], corner[1] + cell - 5, facts, MUTED, size=12))
    height = head + rows * (cell + 14) + 8
    return _picture(columns * cell + 32, height, "Tracks on which policies fail", parts)


def drawing_sheet(study: Study, strokes: Sequence[Floats], tracks: Sequence[Track]) -> str:
    """All drawings: the stroke in red over the repaired road, with a cross for every failure."""
    columns, cell, head = 10, 104, 66
    rows = math.ceil(len(tracks) / columns)
    failed = {failure.track for failure in study.failures}
    parts = [
        _text(16, 26, f"The {len(tracks)} drawings, made by a model of a shaky hand", size=16),
        _text(
            16,
            47,
            "Grey: the repaired road. Red: the stroke. A cross marks where one of the "
            f"{len(study.seeds)} policies left the road, on {len(failed)} drawings.",
            MUTED,
        ),
    ]
    for index, (stroke, track) in enumerate(zip(strokes, tracks, strict=True)):
        low = track.points.min(axis=0)
        size = track.points.max(axis=0) - low
        scale = (cell - 34) / float(size.max())
        corner = np.array([16 + index % columns * cell, head + index // columns * (cell + 8)])

        def placed(
            points: Floats, low: Floats = low, scale: float = scale, corner: Floats = corner
        ) -> Floats:
            return np.asarray(
                corner + [8, cell - 22] + (points - low) * np.array([scale, -scale]),
            )

        width = max(3.0, 2.0 * float(track.half_width.mean()) * scale)
        parts.append(_line(placed(track.points), "#c3cacf", width, closed=True))
        parts.append(_line(placed(np.asarray(stroke)), ACCENT, 1.0))
        for failure in study.failures:
            if failure.track == index:
                x, y = placed(np.array([[failure.x, failure.y]]))[0]
                cross = f"M{x - 4:.1f} {y - 4:.1f}l8 8m0 -8l-8 8"
                parts.append(f"<path d='{cross}' stroke='{SURFACE}' stroke-width='4.5'/>")
                parts.append(f"<path d='{cross}' stroke='{INK}' stroke-width='2'/>")
        parts.append(_text(corner[0], corner[1] + cell - 2, f"{index}", MUTED, size=11))
    height = head + rows * (cell + 8) + 8
    return _picture(columns * cell + 32, height, "All drawings of the test set", parts)
