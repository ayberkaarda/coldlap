import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pytest
from typer.testing import CliRunner

from coldlap import provenance
from coldlap.cli import app
from coldlap.evaluate.figures import (
    drawing_sheet,
    failure_gallery,
    learning_curves,
    worst_tracks,
)
from coldlap.evaluate.study import Entry, Study, run_study
from coldlap.sim.batch import Fleet
from coldlap.track import TrackSet
from coldlap.track.generate import Split, generate


def _straight_on(fleet: Fleet) -> np.ndarray:
    return np.tile([0.0, 1.0], (len(fleet.state), 1))


@pytest.fixture(scope="module")
def study() -> tuple[Study, TrackSet]:
    tracks = TrackSet([generate(Split.TRAIN, i) for i in range(5)])
    entries = [Entry(seed, _straight_on, provenance.collect()) for seed in (1, 2)]
    return run_study("test", "train", tracks, entries, 0, None), tracks


def test_the_gallery_marks_every_failure(study: tuple[Study, TrackSet]) -> None:
    result, tracks = study
    assert [track for track, _ in worst_tracks(result, 3)] == [0, 1, 2]
    picture = ET.fromstring(failure_gallery(result, tracks.tracks, 3))
    crosses = [p for p in picture.iter() if p.get("stroke-width") == "2.5" and not p.get("fill")]
    assert len(crosses) == 6
    assert "5 of 5 tracks" in "".join(picture.itertext())


def test_a_gallery_without_failures_is_empty_but_valid(study: tuple[Study, TrackSet]) -> None:
    result, tracks = study
    picture = ET.fromstring(
        failure_gallery(result.model_copy(update={"failures": ()}), tracks.tracks)
    )
    assert "0 of 5 tracks" in "".join(picture.itertext())


def test_the_sheet_shows_every_drawing(study: tuple[Study, TrackSet]) -> None:
    result, tracks = study
    strokes = [track.points for track in tracks.tracks]
    picture = ET.fromstring(drawing_sheet(result, strokes, tracks.tracks))
    lines = [p for p in picture.iter() if p.get("stroke-width") == "1.0"]
    crosses = [p for p in picture.iter() if p.get("stroke-width") == "2"]
    assert len(lines) == 5
    assert len(crosses) == len(result.failures)


def test_the_curve_shows_the_median() -> None:
    curves = [np.array([[1.0, 10.0, 0.1], [2.0, 20.0, rate]]) for rate in (0.5, 0.9, 0.8)]
    assert "80.0%" in learning_curves(curves)
    with pytest.raises(ValueError, match="same moments"):
        learning_curves([curves[0], curves[1][:1]])


def test_stored_results_are_compared_in_one_table(
    study: tuple[Study, TrackSet], tmp_path: Path
) -> None:
    files = []
    for name in ("first", "second"):
        file = tmp_path / f"{name}.json"
        content = study[0].model_copy(update={"name": name}).model_dump_json()
        file.write_text(content, encoding="utf-8")
        files.append(str(file))
    shown = CliRunner().invoke(app, ["compare", *files])
    assert shown.exit_code == 0
    lines = shown.output.splitlines()
    assert [line.split("|")[1].strip() for line in lines[2:]] == ["first", "second"]
