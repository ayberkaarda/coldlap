"""Golden vectors: inputs with the outputs that both simulators have to give.

The file is written once and stored in the repository. One test in Python fails if it is stale,
and tests in TypeScript fail if that simulator gives other values.
"""

import json
from collections.abc import Sequence
from pathlib import Path

import numpy as np

from coldlap.compiled import Floats
from coldlap.export.onnx_file import export_policy, run_file, sample_observations
from coldlap.export.replay import write_replay
from coldlap.learn.training import StoredPolicy, as_driver
from coldlap.sim import observation, road, vehicle
from coldlap.sim.batch import Fleet
from coldlap.track import Track, TrackSet
from coldlap.track.drawing import repair
from coldlap.track.generate import Split, generate
from coldlap.track.hand import draw

FORMAT = 1
STEPS = 400
STROKES = 24


def _list(values: Floats) -> list[float]:
    """Numbers with 12 significant digits, far more than the tolerance of the tests."""
    return [float(f"{value:.12g}") for value in np.asarray(values).ravel()]


def _exact(values: Floats) -> list[float]:
    """Inputs without any rounding, because small differences would grow in the outputs."""
    return [float(value) for value in np.asarray(values).ravel()]


def _track(track: Track) -> dict[str, object]:
    return {"points": _exact(track.points), "halfWidth": _exact(track.half_width)}


def _constants() -> dict[str, object]:
    names = (
        *("TIME_STEP", "WHEELBASE", "HALF_WIDTH", "MAX_STEER", "STEER_RATE", "GRIP", "MAX_DRIVE"),
        *("MAX_POWER", "MAX_BRAKE", "DRAG", "ROLLING", "SCRUB"),
    )
    return {
        "vehicle": {name: getattr(vehicle, name) for name in names},
        "inputs": list(observation.NAMES),
        "rayRange": road.RAY_RANGE,
    }


def _steps(random: np.random.Generator, tracks: Sequence[Track]) -> list[dict[str, object]]:
    """Single steps from states all over the road, also sliding and leaving it."""
    result: list[dict[str, object]] = []
    whole = TrackSet(tracks)
    for number in range(STEPS):
        on = int(random.integers(len(tracks)))
        # Every tenth car stands just before the start line.
        nodes = len(tracks[on])
        node = nodes - 1 if number % 10 == 0 else int(random.integers(nodes))
        fleet = Fleet.standing(TrackSet([tracks[on]]), np.zeros(1, dtype=np.int64))
        fleet.place(np.array([0]), np.array([0]), np.array([node]))
        room = float(whole.tracks[on].half_width[node]) - vehicle.HALF_WIDTH
        tangent = tracks[on].tangent[node]
        aside = random.uniform(-room, room)
        ahead = random.uniform(-0.2, 0.9)
        fleet.state[0, vehicle.X] += tangent[0] * ahead - tangent[1] * aside
        fleet.state[0, vehicle.Y] += tangent[1] * ahead + tangent[0] * aside
        fleet.state[0, vehicle.HEADING] += random.normal(0.0, 0.4)
        fleet.state[0, vehicle.SPEED] = random.uniform(0.0, 28.0)
        fleet.state[0, vehicle.STEER] = random.uniform(-vehicle.MAX_STEER, vehicle.MAX_STEER)
        before = fleet.state[0].copy()
        action = random.uniform(-1.0, 1.0, (1, 2))
        fleet.advance(action)
        seen = np.empty((1, observation.SIZE))
        observation.observe(fleet, seen)
        result.append(
            {
                "track": on,
                "node": node,
                "state": _exact(before),
                "action": _exact(action),
                "after": _list(fleet.state[0]),
                "segment": int(fleet.segment[0]),
                "passed": _list(fleet.passed)[0],
                "progress": _list(fleet.progress)[0],
                "offset": _list(fleet.offset)[0],
                "failed": bool(fleet.failed[0]),
                "observation": _list(seen),
            }
        )
    return result


def _strokes() -> list[dict[str, object]]:
    angle = np.linspace(0.0, 2.0 * np.pi, 200)
    # Lopsided, because a symmetric line has several places that are equally bad.
    eight = np.column_stack([60.0 * np.sin(angle), 30.0 * np.sin(2.0 * angle + 0.1)])
    refused = [
        eight,
        np.array([[0.0, 0.0], [150.0, 0.0], [150.0, 10.0]]),
        np.array([[0.0, 0.0], [5.0, 0.0], [5.0, 5.0]]),
        np.array([[0.0, 0.0], [90.0, 0.0], [90.0, 5.0], [0.0, 5.0], [0.0, 0.0]]),
        60.0 * eight,
    ]
    result: list[dict[str, object]] = []
    for stroke in [*(draw(i) for i in range(STROKES)), *refused]:
        outcome = repair(stroke)
        result.append(
            {
                "stroke": _exact(stroke),
                "points": _list(outcome.track.points) if outcome.track else None,
                "problem": (
                    {
                        "reason": str(outcome.problem.reason),
                        "x": outcome.problem.x,
                        "y": outcome.problem.y,
                    }
                    if outcome.problem
                    else None
                ),
            }
        )
    return result


def golden_vectors() -> str:
    """The content of the file."""
    tracks = [generate(Split.TRAIN, i, level) for i, level in enumerate((0.0, 0.5, 0.8, 1.0))]
    data = {
        "format": FORMAT,
        "constants": _constants(),
        "tracks": [
            {**_track(t), "curvature": _list(t.curvature), "tangent": _list(t.tangent)}
            for t in tracks
        ],
        "steps": _steps(np.random.default_rng(20), tracks),
        "strokes": _strokes(),
    }
    return json.dumps(data, separators=(",", ":")) + "\n"


def write_policy_golden(folder: Path, stored: StoredPolicy) -> None:
    """Write a policy, its actions on fixed observations, and one lap that it drives."""
    file = folder / "policy.onnx"
    export_policy(stored, file)
    seen = sample_observations(1000, seed=1)
    data = {
        "observations": [[float(f"{v:.9g}") for v in row] for row in seen],
        "actions": [[float(f"{v:.9g}") for v in row] for row in run_file(file, seen)],
    }
    text = json.dumps(data, separators=(",", ":")) + "\n"
    (folder / "policy.json").write_text(text, encoding="utf-8", newline="\n")
    driver = as_driver(stored.policy, stored.config.driving.hidden_inputs)
    write_replay(folder / "replay.bin", generate(Split.TRAIN, 2, 0.8), driver, stored.decisions)


def write_golden(path: Path) -> None:
    """Write the file. Do this after every change of the physics."""
    path.write_text(golden_vectors(), encoding="utf-8", newline="\n")
