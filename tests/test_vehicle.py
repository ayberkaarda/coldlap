import math

import numpy as np
import pytest
from hypothesis import given
from hypothesis import strategies as st

from direksiyon.compiled import Floats
from direksiyon.sim import vehicle as v

UNIT = st.floats(-1.0, 1.0)
STATES = st.tuples(
    st.floats(-50.0, 50.0),
    st.floats(-50.0, 50.0),
    st.floats(-3.1, 3.1),
    st.floats(0.0, 28.0),
    st.floats(-v.MAX_STEER, v.MAX_STEER),
).map(lambda values: np.array([*values, 0.0]))


def _drive(state: Floats, steering: float, pedal: float, seconds: float, dt: float) -> Floats:
    state = state.copy()
    for _ in range(round(seconds / dt)):
        v.step_vehicle(state, steering, pedal, dt)
    return state


@given(STATES, UNIT, st.floats(-1.0, 0.0))
def test_speed_never_rises_without_the_engine(state: Floats, steering: float, pedal: float) -> None:
    before = state[v.SPEED]
    v.step_vehicle(state, steering, pedal, v.TIME_STEP)
    assert 0.0 <= state[v.SPEED] <= before


@given(STATES, UNIT, UNIT)
def test_tyres_never_give_more_than_the_grip(state: Floats, steering: float, pedal: float) -> None:
    before = state.copy()
    v.step_vehicle(state, steering, pedal, v.TIME_STEP)
    turned = math.remainder(state[v.HEADING] - before[v.HEADING], math.tau) / v.TIME_STEP
    lateral = turned * before[v.SPEED] ** 2 / max(1e-9, (before[v.SPEED] + state[v.SPEED]) / 2)
    assert abs(lateral) <= v.GRIP * (1.0 + 1e-6)


@given(STATES, UNIT, UNIT)
def test_a_mirrored_step_is_the_mirror_of_the_step(
    state: Floats, steering: float, pedal: float
) -> None:
    flip = np.array([1.0, -1.0, -1.0, 1.0, -1.0, 1.0])
    mirrored = state * flip
    v.step_vehicle(state, steering, pedal, v.TIME_STEP)
    v.step_vehicle(mirrored, -steering, pedal, v.TIME_STEP)
    np.testing.assert_allclose(mirrored, state * flip, atol=1e-12)


@pytest.mark.parametrize("radius", [8.0, 15.0, 30.0])
def test_cornering_at_the_limit_matches_the_formula(radius: float) -> None:
    # Coasting with lateral acceleration v²/r equal to the grip: just below the car holds the
    # radius, just above it runs wide.
    limit = math.sqrt(v.GRIP * radius)
    steer = math.atan(v.WHEELBASE / radius)
    for factor, holds in ((0.999, True), (1.02, False)):
        state = np.array([0.0, 0.0, 0.0, limit * factor, steer, 0.0])
        v.step_vehicle(state, steer / v.MAX_STEER, 0.0, v.TIME_STEP)
        assert bool(state[v.SLIP] == 0.0) is holds
        distance = v.TIME_STEP * (limit * factor + state[v.SPEED]) / 2
        actual = distance / state[v.HEADING]
        assert actual == pytest.approx(radius if holds else radius * factor**2, rel=1e-9)


def test_braking_takes_grip_from_cornering() -> None:
    steer = math.atan(v.WHEELBASE / 12.0)
    turned = []
    for pedal in (0.0, -0.5, -1.0):
        state = np.array([0.0, 0.0, 0.0, 14.0, steer, 0.0])
        v.step_vehicle(state, steer / v.MAX_STEER, pedal, v.TIME_STEP)
        turned.append(float(state[v.HEADING]))
    assert turned[0] > turned[1] > turned[2] > 0.0


@pytest.mark.parametrize(("steering", "pedal"), [(0.0, 1.0), (0.2, 0.6), (-0.9, 0.3), (0.5, -0.4)])
def test_smaller_steps_converge(steering: float, pedal: float) -> None:
    start = np.array([0.0, 0.0, 0.3, 11.0, 0.0, 0.0])
    exact = _drive(start, steering, pedal, 1.0, 1e-5)
    errors = [
        float(np.linalg.norm((_drive(start, steering, pedal, 1.0, dt) - exact)[:4]))
        for dt in (v.TIME_STEP, v.TIME_STEP / 4)
    ]
    assert errors[0] < 0.25
    assert errors[1] < errors[0] / 2.5


def test_top_speed_is_where_the_car_stops_accelerating() -> None:
    state = _drive(np.zeros(6), 0.0, 1.0, 200.0, v.TIME_STEP)
    assert state[v.SPEED] == pytest.approx(v.TOP_SPEED, rel=1e-3)
    assert 26.0 < v.TOP_SPEED < 30.0


def test_a_car_at_rest_stays_at_rest() -> None:
    state = _drive(np.zeros(6), 1.0, -1.0, 1.0, v.TIME_STEP)
    np.testing.assert_array_equal(state[:4], 0.0)
