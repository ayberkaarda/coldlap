from pathlib import Path

from numba.core import config

from coldlap.compiled import source_digest


def test_every_state_of_the_code_has_its_own_cache(tmp_path: Path) -> None:
    (tmp_path / "part").mkdir()
    (tmp_path / "a.py").write_text("x = 1")
    (tmp_path / "part/b.py").write_text("y = 1")
    first = source_digest(tmp_path)
    assert source_digest(tmp_path) == first
    (tmp_path / "part/b.py").write_text("y = 2")
    assert source_digest(tmp_path) != first


def test_the_cache_is_in_use() -> None:
    assert "compiled-" in str(config.CACHE_DIR)  # type: ignore[attr-defined]
