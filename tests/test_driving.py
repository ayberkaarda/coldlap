import numpy as np
import pytest

from direksiyon.compiled import Floats
from direksiyon.learn.driving import (
    ACTION_REPEAT,
    DECISION_TIME,
    CurriculumConfig,
    DrivingConfig,
    DrivingEnvironment,
    RewardConfig,
    input_mask,
)
from direksiyon.sim import observation, road, vehicle
from direksiyon.track import TrackSet
from direksiyon.track.generate import Split, generate
from tests.shapes import circle

SMALL = DrivingConfig(cars=32, tracks=24, seconds=4.0)


def _follow(seen: Floats, speed: float) -> Floats:
    """Keep to the middle of the road at a constant speed."""
    bend = seen[:, observation.NAMES.index("curvature_0")]
    aside = seen[:, observation.NAMES.index("distance_+90")] - seen[:, 0]
    steer = np.arctan(bend * vehicle.WHEELBASE) + 0.05 * aside
    pedal = speed - seen[:, observation.NAMES.index("speed")]
    actions: Floats = np.column_stack([steer / vehicle.MAX_STEER, pedal])
    return actions.clip(-1.0, 1.0)


def _earned(environment: DrivingEnvironment, actions: list[Floats]) -> float:
    environment.reset()
    environment.age[:] = 0
    return float(sum(environment.step(action).reward.mean() for action in actions))


def test_observation_has_a_name_for_every_input() -> None:
    assert len(observation.NAMES) == len(set(observation.NAMES)) == road.SENSORS + 3
    assert observation.NAMES[0] == "distance_-90"
    environment = DrivingEnvironment(SMALL, seed=1)
    seen = environment.reset()
    assert seen.shape == (32, observation.SIZE)
    np.testing.assert_array_equal(seen[:, observation.NAMES.index("speed")], 0.0)
    np.testing.assert_allclose(
        seen[:, 0] + seen[:, observation.NAMES.index("distance_+90")],
        2.0
        * environment.tracks.arrays.half_width[
            environment.tracks.arrays.first[environment.fleet.track] + environment.fleet.segment
        ],
        atol=0.2,
    )


def test_a_time_limit_stops_and_an_accident_fails() -> None:
    track = TrackSet([circle(40.0)])
    config = SMALL.model_copy(update={"seconds": 3.0})
    environment = DrivingEnvironment(config, seed=1, tracks=track)
    environment.reset()
    environment.age[:] = 0
    # Half of the cars wait. The others drive straight on until they leave the road.
    actions = np.zeros((32, 2))
    actions[16:, 1] = 1.0
    failures = stops = 0
    for _ in range(environment.limit):
        result = environment.step(actions)
        assert not (result.failed & result.stopped).any()
        assert not result.failed[:16].any()
        failures += int(result.failed.sum())
        stops += int(result.stopped.sum())
        assert (result.reward[result.failed] < -4.0).all()
        # A car that has ended stands on a new start, and the state it reached is still known.
        over = result.failed | result.stopped
        speed = observation.NAMES.index("speed")
        np.testing.assert_array_equal(result.observation[over, speed], 0.0)
        np.testing.assert_array_equal(result.observation[~over], result.reached[~over])
    assert stops >= 16
    assert failures == 16


def test_honest_driving_earns_more_than_any_trick() -> None:
    config = DrivingConfig(cars=8, seconds=60.0)
    environment = DrivingEnvironment(config, seed=1, tracks=TrackSet([circle(30.0, 4.5)]))
    count = round(20.0 / DECISION_TIME)

    honest = 0.0
    seen = environment.reset()
    environment.age[:] = 0
    for _ in range(count):
        result = environment.step(_follow(seen, 5.0))
        assert not result.failed.any()
        seen, honest = result.observation, honest + float(result.reward.mean())

    waiting = _earned(environment, [np.zeros((8, 2))] * count)
    crash = np.tile([[0.0, 1.0]], (8, 1))
    crashing = _earned(environment, [crash] * count)
    # Circles on the spot: full steering lock at walking speed.
    circles = [np.tile([[1.0, 0.12 if t % 8 == 0 else 0.0]], (8, 1)) for t in range(count)]
    circling = _earned(environment, circles)
    assert honest > 8.0
    assert waiting == pytest.approx(0.0, abs=0.05)
    assert circling < honest / 4
    assert crashing < 0.0


def test_going_back_and_forth_earns_nothing() -> None:
    environment = DrivingEnvironment(SMALL, seed=1, tracks=TrackSet([circle(30.0)]))
    nothing = np.zeros(32)
    never = np.zeros(32, dtype=np.bool_)
    there = environment.reward(np.full(32, 3.0), nothing, nothing, never)
    back = environment.reward(np.full(32, -3.0), nothing, nothing, never)
    np.testing.assert_allclose(there + back, 0.0, atol=1e-12)


def test_curriculum_opens_tracks_only_while_the_cars_cope() -> None:
    plan = CurriculumConfig(start=0.25, rise=0.5, wanted=0.7)
    config = SMALL.model_copy(update={"curriculum": plan})
    environment = DrivingEnvironment(config, seed=1)
    difficulty = [track.difficulty for track in environment.tracks.tracks]
    assert difficulty == sorted(difficulty)
    environment.reset()
    assert environment.fleet.track.max() < 6
    environment.ended, environment.unfailed = 10, 6
    assert environment.end_round() == pytest.approx(0.6)
    assert environment.open == 0.25
    environment.ended, environment.unfailed = 10, 8
    environment.end_round()
    assert environment.open == 0.75
    environment.ended, environment.unfailed = 10, 10
    environment.end_round()
    assert environment.open == 1.0
    assert environment.end_round() == 0.0


def test_training_tracks_belong_to_the_seed() -> None:
    first, second = (DrivingEnvironment(SMALL, seed=s).tracks for s in (1, 2))
    lengths = {track.length for track in first.tracks}
    assert lengths.isdisjoint(track.length for track in second.tracks)
    assert lengths.isdisjoint(generate(Split.VALIDATION, i).length for i in range(24))


def test_hidden_inputs_are_zero() -> None:
    mask = input_mask(("curvature", "slip"))
    assert mask.sum() == observation.SIZE - road.CURVES - 1
    config = SMALL.model_copy(update={"hidden_inputs": ("distance",)})
    np.testing.assert_array_equal(DrivingEnvironment(config, 1).reset()[:, : road.RAYS], 0.0)
    with pytest.raises(ValueError, match="no input"):
        input_mask(("camera",))


def test_steering_jerk_and_slip_cost() -> None:
    config = SMALL.model_copy(update={"reward": RewardConfig(jerk=0.5, slip=0.3)})
    environment = DrivingEnvironment(config, seed=1)
    ones, never = np.ones(32), np.zeros(32, dtype=np.bool_)
    found = environment.reward(ones * 0.0, ones * 2.0, ones, never)
    np.testing.assert_allclose(found, -0.8)
    assert ACTION_REPEAT * vehicle.TIME_STEP == DECISION_TIME
