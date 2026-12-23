import math

import numpy as np
import pytest

from coldlap.evaluate.laps import drive_laps
from coldlap.reference import compute
from coldlap.reference.compute import NoReference, Reference, compute_reference
from coldlap.reference.drivers import pursuit_driver, tracking_driver
from coldlap.reference.line import line_at, minimum_curvature, speed_profile
from coldlap.reference.optimal import Margins, SolverError, plan_lap
from coldlap.sim import vehicle as car
from coldlap.track import Track, TrackSet
from coldlap.track.generate import Split, generate
from tests.shapes import circle, stadium

RESERVE = Margins(grip=0.96, edge=0.2)


def test_minimum_curvature_uses_the_road_and_bends_less() -> None:
    shares = []
    for index in range(5, 11):
        track = generate(Split.TRAIN, index, 0.8)
        line = minimum_curvature(track, 0.2)
        room = track.half_width - car.HALF_WIDTH - 0.2
        assert (np.abs(line.offset) <= room + 1e-6).all()
        assert np.abs(line.offset).max() > 0.9 * room.min()
        middle = line_at(track, np.zeros(len(track)))
        shares.append(np.square(line.curvature).sum() / np.square(middle.curvature).sum())
    assert max(shares) < 0.9
    assert np.mean(shares) < 0.7


def test_speed_profile_respects_every_limit() -> None:
    track = generate(Split.TRAIN, 5, 0.8)
    line = minimum_curvature(track, 0.2)
    speed = speed_profile(line, car.GRIP)
    assert speed[0] == 0.0
    assert (speed**2 * np.abs(line.curvature) <= car.GRIP * (1 + 1e-9)).all()
    change = (speed[1:] ** 2 - speed[:-1] ** 2) / (2.0 * line.gaps[:-1])
    assert change.max() <= car.MAX_DRIVE
    slowest = car.MAX_BRAKE + car.DRAG * car.TOP_SPEED**2 + car.ROLLING
    assert change.min() >= -slowest - 1e-9


def test_plan_on_a_circle_reaches_the_speed_of_the_formula() -> None:
    # After the start, the best path is the inner edge at the speed where grip = v² / r.
    radius, half_width = 30.0, 3.0
    plan = plan_lap(circle(radius, half_width), RESERVE)
    inner = radius - half_width + car.HALF_WIDTH + RESERVE.edge
    middle = slice(70, 115)  # Before the car swings out for the finish.
    np.testing.assert_allclose(plan.offset[middle], radius - inner, atol=0.05)
    expected = math.sqrt(car.GRIP * RESERVE.grip * inner)
    np.testing.assert_allclose(plan.speed[middle], expected, rtol=0.02)


def test_plan_keeps_all_limits_of_the_car() -> None:
    track = generate(Split.TRAIN, 9, 0.7)
    plan = plan_lap(track, RESERVE)
    room = np.append(track.half_width, track.half_width[0]) - car.HALF_WIDTH - RESERVE.edge
    assert (np.abs(plan.offset) <= room + 1e-5).all()
    assert (np.abs(plan.steer) <= car.MAX_STEER + 1e-6).all()
    rate = np.diff(plan.steer) / np.diff(plan.time)
    assert np.abs(rate).max() <= car.STEER_RATE + 1e-5
    lateral = plan.speed**2 * np.tan(plan.steer) / car.WHEELBASE
    assert np.hypot(lateral, plan.push).max() <= car.GRIP * RESERVE.grip + 1e-4
    assert (plan.push * plan.speed).max() <= car.MAX_POWER + 1e-3
    assert plan.speed[0] == pytest.approx(0.0, abs=1e-6)


def test_references_are_driven_and_beat_the_hand_written_driver() -> None:
    tracks = [generate(Split.TRAIN, i, 0.6) for i in range(3)]
    found = [compute_reference(track) for track in tracks]
    times = np.array([r.time for r in found if isinstance(r, Reference)])
    assert len(times) == 3
    planned = np.array([r.plan.time[-1] for r in found if isinstance(r, Reference)])
    # The plan and the lap in the simulator are two independent models of the same car.
    np.testing.assert_allclose(times, planned, rtol=0.01)

    lines = [minimum_curvature(track, 0.3) for track in tracks]
    speeds = [speed_profile(line, 0.75 * car.GRIP) for line in lines]
    hand = drive_laps(TrackSet(tracks), pursuit_driver(lines, speeds))
    assert hand.finished.all()
    assert (times < hand.time).all()


def test_the_tracking_driver_follows_many_plans_at_once() -> None:
    tracks = [generate(Split.TRAIN, i, 0.3) for i in range(3)]
    plans = [plan_lap(track, RESERVE) for track in tracks]
    together = drive_laps(TrackSet(tracks), tracking_driver(plans))
    alone = [
        drive_laps(TrackSet([track]), tracking_driver([plan])).time[0]
        for track, plan in zip(tracks, plans, strict=True)
    ]
    np.testing.assert_allclose(together.time, alone, atol=1e-9)


def test_failures_are_counted_and_not_hidden(monkeypatch: pytest.MonkeyPatch) -> None:
    track = Track.from_line(stadium(60.0, 15.0), 3.0)
    good = plan_lap(track, RESERVE)
    calls = iter([None, "leaves", None, "leaves", "good"])

    def planned(_track: Track, _margins: Margins) -> object:
        outcome = next(calls, None)
        if outcome is None:
            raise SolverError("test")
        if outcome == "good":
            return good
        return type(good)(
            good.time, good.offset + 9.0, good.angle, good.speed, good.steer, good.push
        )

    monkeypatch.setattr(compute, "plan_lap", planned)
    result = compute_reference(track)
    assert isinstance(result, Reference)
    assert (result.unsolved, result.rejected) == (2, 2)
    assert compute_reference(track) == NoReference(unsolved=5, rejected=0)
