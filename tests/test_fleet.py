import math

import numba
import numpy as np
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from coldlap.compiled import Floats
from coldlap.sim import road, vehicle
from coldlap.sim.batch import Fleet
from coldlap.sim.road import locate
from coldlap.track import TrackSet
from coldlap.track.generate import Split, generate
from tests.plain_simulator import PlainCar
from tests.shapes import circle


def _steady(fleet: Fleet) -> Floats:
    """Actions of a cautious driver: follow the bend ahead and keep to the middle."""
    sensors = np.empty((len(fleet), road.SENSORS))
    fleet.sense(sensors)
    bend = sensors[:, road.RAYS]
    left, right = sensors[:, road.RAYS - 1], sensors[:, 0]
    steer = np.arctan(bend * vehicle.WHEELBASE) + 0.05 * (left - right)
    sharpest = np.abs(sensors[:, road.RAYS : road.RAYS + 4]).max(axis=1)
    pedal = 0.4 * (
        np.minimum(9.0, np.sqrt(4.0 / (sharpest + 1e-3))) - fleet.state[:, vehicle.SPEED]
    )
    actions: Floats = np.column_stack([steer / vehicle.MAX_STEER, pedal])
    return actions.clip(-1.0, 1.0)


@settings(max_examples=12, deadline=None)
@given(st.integers(0, 10**6))
def test_the_fleet_equals_the_plain_car(seed: int) -> None:
    random = np.random.default_rng(seed)
    track = generate(Split.TRAIN, seed)
    node = int(random.integers(len(track)))
    fleet = Fleet.standing(TrackSet([track]), np.zeros(1, dtype=np.int64), np.array([node]))
    plain = PlainCar(track, node)
    sensors = np.empty((1, road.SENSORS))
    for step in range(160):
        action = _steady(fleet) + random.normal(0.0, 0.15, (1, 2))
        action = np.clip(action, -1.0, 1.0)
        fleet.advance(action)
        plain.step(float(action[0, 0]), float(action[0, 1]))
        found = [*fleet.state[0], fleet.progress[0], fleet.offset[0]]
        expected = [
            *(plain.x, plain.y, plain.heading, plain.speed, plain.steer, plain.slip),
            *(plain.progress, plain.offset),
        ]
        np.testing.assert_allclose(found, expected, atol=1e-8)
        assert bool(fleet.failed[0]) is plain.failed
        if step % 20 == 0:
            fleet.sense(sensors)
            np.testing.assert_allclose(sensors[0, : road.RAYS], plain.rays(), atol=1e-6)


def test_a_lap_around_a_circle_has_the_length_of_the_circle() -> None:
    fleet = Fleet.standing(TrackSet([circle(30.0)]), np.zeros(1, dtype=np.int64))
    angle = 0.0
    before = math.atan2(fleet.state[0, vehicle.Y], fleet.state[0, vehicle.X])
    while angle < 2.0 * math.pi:
        fleet.advance(_steady(fleet))
        assert not fleet.failed[0]
        now = math.atan2(fleet.state[0, vehicle.Y], fleet.state[0, vehicle.X])
        angle += (now - before) % (2.0 * math.pi)
        before = now
    assert fleet.progress[0] == pytest.approx(2.0 * math.pi * 30.0, abs=0.5)


def test_mirrored_world_gives_mirrored_sensors() -> None:
    tracks = [generate(Split.TRAIN, i) for i in range(40)]
    cars = np.arange(40, dtype=np.int64)
    a = Fleet.standing(TrackSet(tracks), cars)
    b = Fleet.standing(TrackSet([track.mirrored() for track in tracks]), cars)
    first, second = np.empty((40, road.SENSORS)), np.empty((40, road.SENSORS))
    for _ in range(60):
        action = _steady(a)
        a.advance(action, repeats=2)
        b.advance(action * np.array([-1.0, 1.0]), repeats=2)
        a.sense(first)
        b.sense(second)
        curves = slice(road.RAYS, road.RAYS + road.CURVES)
        np.testing.assert_allclose(
            second[:, : road.RAYS], first[:, : road.RAYS][:, ::-1], atol=1e-6
        )
        np.testing.assert_allclose(np.abs(second[:, curves]), np.abs(first[:, curves]), atol=1e-9)
        np.testing.assert_allclose(second[:, curves.stop :], first[:, curves.stop :], atol=1e-9)


def test_a_failed_car_stays_where_it_left_the_road() -> None:
    fleet = Fleet.standing(TrackSet([circle(30.0)]), np.zeros(2, dtype=np.int64))
    straight_on = np.array([[-0.3, 1.0], [0.0, 0.0]])
    fleet.advance(straight_on, repeats=400)
    assert fleet.failed.tolist() == [True, False]
    assert abs(fleet.offset[0]) + vehicle.HALF_WIDTH == pytest.approx(3.0, abs=0.4)
    where = fleet.state.copy()
    fleet.advance(straight_on, repeats=10)
    np.testing.assert_array_equal(fleet.state[0], where[0])
    fleet.place(np.array([0]), np.array([0]), np.array([10]))
    assert not fleet.failed[0]
    assert fleet.progress[0] == 0.0


def test_driving_backwards_over_the_start_lowers_the_progress() -> None:
    fleet = Fleet.standing(TrackSet([circle(30.0)]), np.zeros(1, dtype=np.int64))
    fleet.state[0, vehicle.HEADING] += math.pi
    # The road now bends to the right of the car.
    fleet.advance(np.array([[-0.09, 0.4]]), repeats=80)
    assert not fleet.failed[0]
    assert fleet.progress[0] < -3.0


def test_the_number_of_threads_changes_nothing() -> None:
    tracks = TrackSet([generate(Split.TRAIN, i) for i in range(16)])
    results = []
    before = numba.get_num_threads()
    try:
        for threads in (1, before):
            numba.set_num_threads(threads)
            fleet = Fleet.standing(tracks, np.arange(64, dtype=np.int64) % 16)
            for _ in range(200):
                fleet.advance(_steady(fleet), repeats=2)
            results.append(fleet.state.copy())
    finally:
        numba.set_num_threads(before)
    np.testing.assert_array_equal(results[0], results[1])


def test_wrong_input_is_refused() -> None:
    fleet = Fleet.standing(TrackSet([circle(30.0)]), np.zeros(2, dtype=np.int64))
    with pytest.raises(ValueError, match="shape"):
        fleet.advance(np.zeros((3, 2)))
    with pytest.raises(ValueError, match="finite"):
        fleet.advance(np.full((2, 2), np.nan))
    with pytest.raises(IndexError, match="track"):
        fleet.place(np.array([0]), np.array([1]), np.array([0]))
    with pytest.raises(IndexError, match="node"):
        fleet.place(np.array([0]), np.array([0]), np.array([10_000]))
    with pytest.raises(ValueError, match="at least one"):
        TrackSet([])


def test_a_node_between_two_segments_always_belongs_to_the_first() -> None:
    track = generate(Split.TRAIN, 2, 0.8)
    tracks = TrackSet([track])
    outside = np.flatnonzero(np.abs(track.curvature) > 0.02)
    assert len(outside) > 20
    for node in outside.tolist():
        before = track.points[node] - track.points[node - 1]
        after = track.points[(node + 1) % len(track)] - track.points[node]
        # Along this direction, both segments end at the same distance.
        away = before / np.hypot(*before) - after / np.hypot(*after)
        x, y = track.points[node] + 2.0 * away / np.hypot(*away)
        segment, passed, _ = locate(tracks.arrays, 0, float(x), float(y), node, 3, 5)
        assert (segment, passed) == ((node - 1) % len(track), 1.0)
