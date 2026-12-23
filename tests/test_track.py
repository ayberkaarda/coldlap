import math

import numpy as np
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from direksiyon.track import InvalidTrackError, Reason, Track, find_problem, validated
from direksiyon.track.generate import Split, generate
from tests.shapes import circle, stadium

NUMBERS = st.integers(0, 2**40)
LEVELS = st.floats(0.0, 1.0)


@settings(max_examples=300, deadline=None)
@given(st.sampled_from(Split), NUMBERS, LEVELS)
def test_every_generated_track_is_valid(split: Split, index: int, level: float) -> None:
    track = generate(split, index, level)
    assert find_problem(track) is None
    assert find_problem(track.mirrored()) is None


def test_generation_is_repeatable_and_splits_differ() -> None:
    first = generate(Split.TRAIN, 7)
    np.testing.assert_array_equal(first.points, generate(Split.TRAIN, 7).points)
    np.testing.assert_array_equal(first.half_width, generate(Split.TRAIN, 7).half_width)
    assert first.length != generate(Split.TEST, 7).length
    assert first.length != generate(Split.TRAIN, 8).length


def test_level_raises_the_measured_difficulty() -> None:
    medians = [
        np.median([generate(Split.TRAIN, i, level).difficulty for i in range(150)])
        for level in (0.0, 0.5, 1.0)
    ]
    assert medians[0] * 1.3 < medians[1]
    assert medians[1] * 1.3 < medians[2]


def test_level_outside_its_range_is_refused() -> None:
    with pytest.raises(ValueError, match="level"):
        generate(Split.TRAIN, 0, 1.5)


@pytest.mark.parametrize(
    ("track", "reason"),
    [
        (circle(10.0), Reason.TOO_SHORT),
        (circle(260.0), Reason.TOO_LONG),
        (circle(40.0, half_width=1.0), Reason.BAD_WIDTH),
        (circle(40.0, half_width=6.0), Reason.BAD_WIDTH),
        (Track.from_line(stadium(80.0, 4.8), 2.5), Reason.TOO_TIGHT),
        (Track.from_line(stadium(80.0, 6.1), 5.0), Reason.TOO_TIGHT),
    ],
)
def test_each_limit_has_its_reason(track: Track, reason: Reason) -> None:
    problem = find_problem(track)
    assert problem is not None
    assert problem.reason is reason
    with pytest.raises(InvalidTrackError, match=reason):
        validated(track)


def test_crossing_is_found_where_it_is() -> None:
    angle = np.linspace(0.0, 2.0 * math.pi, 800, endpoint=False)
    eight = np.column_stack([60.0 * np.sin(angle), 30.0 * np.sin(2.0 * angle)])
    problem = find_problem(Track.from_line(eight, 3.0))
    assert problem is not None
    assert problem.reason is Reason.TOUCHES_ITSELF
    assert math.hypot(problem.x, problem.y) < 6.0


def test_two_parts_need_ground_between_them() -> None:
    # A peanut whose long sides come within 8 m of each other in the middle.
    angle = np.linspace(0.0, 2.0 * math.pi, 800, endpoint=False)
    height = 4.0 + 16.0 * np.cos(angle) ** 2
    peanut = np.column_stack([60.0 * np.cos(angle), height * np.sin(angle)])
    assert find_problem(Track.from_line(peanut, 3.0)) is None
    problem = find_problem(Track.from_line(peanut, 4.0))
    assert problem is not None
    assert problem.reason is Reason.TOUCHES_ITSELF
    assert math.hypot(problem.x, problem.y) < 3.0


def test_a_line_that_is_not_finite_is_refused() -> None:
    points = circle(30.0).points.copy()
    points[5, 0] = np.nan
    problem = find_problem(Track.from_nodes(points, np.full(len(points), 3.0)))
    assert problem is not None
    assert problem.reason is Reason.NOT_FINITE
