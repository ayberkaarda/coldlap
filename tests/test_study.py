import math
from pathlib import Path

import numpy as np
import pytest
from typer.testing import CliRunner

from coldlap import provenance
from coldlap.cli import app
from coldlap.compiled import Floats
from coldlap.evaluate.laps import Driver, drive_laps
from coldlap.evaluate.study import Entry, Spread, Study, run_study, table
from coldlap.reference.times import ReferenceTimes
from coldlap.sim import observation
from coldlap.sim.batch import Fleet
from coldlap.track import TrackSet
from tests.shapes import circle
from tests.test_driving import _follow


def _steady(speed: float) -> Driver:
    def drive(fleet: Fleet) -> Floats:
        seen = np.empty((len(fleet), observation.SIZE))
        observation.observe(fleet, seen)
        return _follow(seen, speed)

    return drive


def test_spread_ignores_missing_values() -> None:
    assert Spread.of([3.0, 1.0, math.nan, 2.0]) == Spread(median=2.0, lowest=1.0, highest=3.0)
    assert Spread.of([math.nan]).median is None


def test_study_counts_gaps_and_failures() -> None:
    tracks = TrackSet([circle(20.0, 4.0), circle(30.0, 4.0), circle(25.0, 2.0)])
    slow = drive_laps(tracks, _steady(5.0)).time
    reference = np.array([slow[0] / 1.10, slow[1] / 1.20, np.nan])

    def crashes(fleet: Fleet) -> Floats:
        return np.tile([[0.0, 1.0]], (len(fleet), 1))

    origin = provenance.collect()
    entries = [Entry(1, _steady(5.0), origin), Entry(2, crashes, origin)]
    study = run_study("test", "circles", tracks, entries, 10, reference)
    assert study.all.finishing_rate == Spread(median=0.5, lowest=0.0, highest=1.0)
    assert study.all.lap_gap.median == pytest.approx(0.15)
    assert [(f.seed, f.track, f.left_road) for f in study.failures] == [
        (2, 0, True),
        (2, 1, True),
        (2, 2, True),
    ]
    assert sum(band.tracks for band in study.bands) == 3
    assert study.lap_times[1] == (None, None, None)
    assert Study.model_validate_json(study.model_dump_json()) == study
    text = table([study])
    assert "50.0% (0.0% to 100.0%)" in text
    assert len(text.splitlines()) == 3 + len(study.bands)
    with pytest.raises(ValueError, match="reference times"):
        run_study("test", "circles", tracks, entries, 10, reference[:2])


def test_evaluate_command_with_references(tmp_path: Path) -> None:
    times = ReferenceTimes(
        split="validation",
        times=(10.0, None, 12.0),
        attempts=(1, 5, 2),
        unsolved=0,
        rejected=6,
        origin=provenance.collect(),
    )
    file, output = tmp_path / "times.json", tmp_path / "study.json"
    file.write_text(times.model_dump_json(), encoding="utf-8")
    call = ["evaluate", "--baseline", "pursuit", "--tracks", "3", "--references", str(file)]
    result = CliRunner().invoke(app, [*call, "--output", str(output)])
    assert result.exit_code == 0, result.output
    study = Study.model_validate_json(output.read_text(encoding="utf-8"))
    assert study.all.tracks == 3
    assert study.all.finishing_rate.median == 1.0
    wrong = CliRunner().invoke(app, [*call, "--split", "test"])
    assert wrong.exit_code != 0
    assert CliRunner().invoke(app, ["evaluate"]).exit_code != 0


def test_evaluate_command_on_drawings() -> None:
    call = ["evaluate", "--baseline", "pursuit", "--split", "drawing", "--tracks", "4"]
    result = CliRunner().invoke(app, call)
    assert result.exit_code == 0, result.output
    assert "| 4 |" in result.output
