import re
from pathlib import Path

import pytest
from typer.testing import CliRunner

from coldlap import __version__, provenance
from coldlap.cli import app


def test_record_names_every_package() -> None:
    record = provenance.collect()
    assert set(record.packages) == set(provenance.PACKAGES)
    assert record.logical_processors >= 1
    assert len(record.processor) > 3
    assert record.commit is None or re.fullmatch(r"[0-9a-f]{40}", record.commit)


def test_record_outside_a_repository(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path.parent))
    record = provenance.collect()
    assert record.commit is None
    assert not record.modified


def test_info_prints_a_record_that_can_be_read_back() -> None:
    result = CliRunner().invoke(app, ["info"])
    assert result.exit_code == 0
    first, _, record = result.stdout.partition("\n")
    assert first == f"coldlap {__version__}"
    assert provenance.Provenance.model_validate_json(record) == provenance.collect()
