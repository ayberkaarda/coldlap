import json
from pathlib import Path

import numpy as np

from coldlap.export.golden import golden_vectors

FILE = Path("golden/simulator.json")


def _numbers(value: object) -> list[float]:
    if isinstance(value, dict):
        return [n for part in value.values() for n in _numbers(part)]
    if isinstance(value, list):
        return [n for part in value for n in _numbers(part)]
    return [float(value)] if isinstance(value, int | float) else []


def _shape(value: object) -> object:
    if isinstance(value, dict):
        return {key: _shape(part) for key, part in value.items()}
    if isinstance(value, list):
        return [_shape(part) for part in value]
    return "number" if isinstance(value, float) else value


def test_the_stored_vectors_are_current() -> None:
    """After a change of the physics: `coldlap golden`, then adapt the TypeScript simulator."""
    stored, current = json.loads(FILE.read_text(encoding="utf-8")), json.loads(golden_vectors())
    assert _shape(stored) == _shape(current)
    # Mathematical functions may differ in the last digit between operating systems.
    np.testing.assert_allclose(_numbers(stored), _numbers(current), rtol=0, atol=1e-9)


def test_the_vectors_cover_the_rare_cases() -> None:
    steps = json.loads(FILE.read_text(encoding="utf-8"))["steps"]
    assert sum(step["failed"] for step in steps) >= 5
    assert sum(step["after"][5] > 0.0 for step in steps) >= 50
    assert sum(step["segment"] != step["node"] for step in steps) >= 50
    assert sum(step["segment"] == 0 and step["node"] > 0 for step in steps) >= 5
