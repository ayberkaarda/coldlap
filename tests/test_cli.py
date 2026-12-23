import json

from typer.testing import CliRunner

from direksiyon.cli import app


def test_bench_reports_speed_and_origin() -> None:
    result = CliRunner().invoke(app, ["bench", "--threads", "1", "--seconds", "0.2"])
    assert result.exit_code == 0
    record = json.loads(result.stdout)
    assert record["threads"] == 1
    assert record["steps_per_second"] > 0
    assert record["origin"]["packages"]["numba"]


def test_track_describes_a_generated_track() -> None:
    result = CliRunner().invoke(app, ["track", "3", "--split", "test", "--level", "1"])
    assert result.exit_code == 0
    assert "difficulty" in result.stdout
