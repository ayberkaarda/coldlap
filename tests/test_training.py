from pathlib import Path

import numpy as np
import pytest
import torch

from coldlap.compiled import Floats
from coldlap.evaluate.laps import drive_laps
from coldlap.learn.driving import CurriculumConfig, DrivingConfig
from coldlap.learn.ppo import PpoConfig
from coldlap.learn.training import (
    Progress,
    TrainingConfig,
    as_driver,
    load_config,
    load_policy,
    stage_rounds,
    train,
)
from coldlap.sim import observation, vehicle
from coldlap.sim.batch import Fleet
from coldlap.track import TrackSet
from coldlap.track.generate import Split, generate
from tests.shapes import circle
from tests.test_driving import _follow

SHORT = TrainingConfig(
    decisions=300_000,
    stages=5,
    validation_tracks=8,
    validation_level=0.0,
    ppo=PpoConfig(steps=32, batch=2048, learning_rate=1e-3),
    driving=DrivingConfig(cars=256, tracks=128, level=0.0, curriculum=CurriculumConfig(start=1.0)),
)


def test_lap_time_is_measured_between_two_steps() -> None:
    tracks = TrackSet([circle(20.0, 4.0), circle(35.0, 4.0)])

    def driver(fleet: Fleet) -> Floats:
        seen = np.empty((len(fleet), observation.SIZE))
        observation.observe(fleet, seen)
        return _follow(seen, 6.0)

    laps = drive_laps(tracks, driver)
    assert laps.finished.all()
    assert not laps.failed.any()
    np.testing.assert_allclose(laps.distance, tracks.length)
    # Both cars gain speed in the same way, so the longer lap differs only by driving at the speed
    # at which the pedal, (6 - v), balances drag and rolling resistance.
    speed = 6.0
    for _ in range(20):
        speed = 6.0 - (vehicle.ROLLING + vehicle.DRAG * speed**2) / vehicle.MAX_DRIVE
    extra = (tracks.length[1] - tracks.length[0]) / (laps.time[1] - laps.time[0])
    assert extra == pytest.approx(speed, abs=0.02)


def test_a_car_that_fails_or_waits_has_no_lap_time() -> None:
    tracks = TrackSet([circle(20.0)] * 2)

    laps = drive_laps(tracks, lambda _: np.array([[0.0, 1.0], [0.0, 0.0]]))
    assert laps.failed.tolist() == [True, False]
    assert not laps.finished.any()
    assert np.isnan(laps.time).all()
    assert laps.finishing_rate == 0.0
    assert laps.distance[1] == 0.0


def test_stages_are_dense_at_the_start() -> None:
    chosen = stage_rounds(1000, 14)
    assert len(chosen) == 14
    assert chosen[0] == 0
    assert chosen[-1] == 1000
    assert chosen == sorted(set(chosen))
    assert chosen[3] < 15
    assert stage_rounds(3, 14) == [0, 1, 2, 3]


def test_every_config_file_can_be_read() -> None:
    files = sorted(Path("configs").glob("*.toml"))
    assert files
    for file in files:
        load_config(file)


def test_a_short_training_beats_chance_by_far(tmp_path: Path) -> None:
    lines: list[Progress] = []
    final = train(SHORT, seed=1, folder=tmp_path / "run", threads=1, report=lines.append)
    stored = load_policy(final)
    assert stored.decisions == lines[-1].decisions >= SHORT.decisions
    assert stored.config == SHORT
    assert len(list(final.parent.glob("stage-*.pt"))) == 5

    tracks = TrackSet([generate(Split.VALIDATION, 1000 + i, 0.0) for i in range(100)])
    random = np.random.default_rng(0)
    chance = drive_laps(tracks, lambda fleet: random.uniform(-1.0, 1.0, (len(fleet), 2)))
    trained = drive_laps(tracks, as_driver(stored.policy))
    assert chance.finishing_rate == 0.0
    # At least three times as far as chance, in the median of 100 unseen tracks.
    assert np.median(trained.distance) > 3.0 * np.median(chance.distance)


def test_a_policy_with_other_inputs_is_refused(tmp_path: Path) -> None:
    file = tmp_path / "policy.pt"
    torch.save({"format": 1, "inputs": list(observation.NAMES[:-1])}, file)
    with pytest.raises(ValueError, match="other inputs"):
        load_policy(file)
    torch.save({"format": 99}, file)
    with pytest.raises(ValueError, match="format"):
        load_policy(file)
