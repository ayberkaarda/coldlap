import math

import numpy as np
import pytest
from hypothesis import example, given, settings
from hypothesis import strategies as st

from coldlap.compiled import Floats
from coldlap.track import Reason, find_problem
from coldlap.track.drawing import HALF_WIDTH, MAX_SHIFT, repair
from coldlap.track.generate import Split, generate
from coldlap.track.model import Track
from coldlap.track.validate import MIN_RADIUS
from tests.shapes import circle, stadium


def _refusal(stroke: Floats) -> Reason:
    result = repair(stroke)
    assert result.track is None
    assert result.problem is not None
    return result.problem.reason


@settings(max_examples=60, deadline=None)
@example(11680)
@given(st.integers(0, 10**6))
def test_a_line_that_can_be_driven_stays_as_it_is(index: int) -> None:
    line = generate(Split.TRAIN, index).points
    drawn = Track.from_line(line, HALF_WIDTH)
    if find_problem(drawn) is not None:
        return  # This track is valid only with its own, narrower road.
    if np.abs(drawn.curvature).max() * MIN_RADIUS > 0.93:
        return  # Other nodes on the same line can put such a bend just beyond the limit.
    result = repair(np.vstack([line, line[:1]]))
    assert result.track is not None
    distance = np.hypot(*(result.track.points[:, None] - line[None]).transpose(2, 0, 1)).min(axis=1)
    assert distance.max() < 0.55  # Nodes may slide along the line by up to half a node.
    assert result.track.length == pytest.approx(geometry_length(line), rel=2e-3)


def geometry_length(line: Floats) -> float:
    return float(np.hypot(*(np.roll(line, -1, axis=0) - line).T).sum())


@settings(max_examples=60, deadline=None)
@given(st.integers(0, 10**6), st.floats(0.0, 0.5))
def test_a_shaky_drawing_becomes_a_valid_track_near_it(seed: int, shake: float) -> None:
    random = np.random.default_rng(seed)
    line = stadium(70.0, 14.0)
    stroke = np.vstack([line, line[:4]]) + random.normal(0.0, shake, (len(line) + 4, 2))
    track = repair(stroke).track
    assert track is not None
    assert find_problem(track) is None
    distance = np.hypot(*(track.points[:, None] - line[None]).transpose(2, 0, 1)).min(axis=1)
    # The straights of the drawing are single segments, so only the bends can be compared.
    assert distance[np.abs(track.points[:, 0]) > 36.0].max() < MAX_SHIFT


def test_a_small_gap_is_closed_and_a_tail_is_cut() -> None:
    ring = circle(30.0).points
    gap = repair(ring[:-9])
    assert gap.track is not None
    assert gap.track.length == pytest.approx(2.0 * math.pi * 30.0, rel=0.02)
    tail = np.vstack([ring, ring[:20] * np.linspace(1.0, 1.2, 20)[:, None]])
    cut = repair(tail)
    assert cut.track is not None
    assert cut.track.length == pytest.approx(2.0 * math.pi * 30.0, rel=0.05)


def test_a_tight_corner_is_widened() -> None:
    square = np.array([[0.0, 0.0], [60.0, 0.0], [60.0, 60.0], [0.0, 60.0], [0.0, 0.0]])
    track = repair(square).track
    assert track is not None
    assert find_problem(track) is None


def test_refusals_name_their_reason() -> None:
    angle = np.linspace(0.0, 2.0 * math.pi, 400)
    eight = np.column_stack([60.0 * np.sin(angle), 30.0 * np.sin(2.0 * angle)])
    assert _refusal(eight) is Reason.TOUCHES_ITSELF
    assert _refusal(np.array([[0.0, 0.0], [150.0, 0.0], [150.0, 10.0]])) is Reason.OPEN
    assert _refusal(np.array([[0.0, 0.0], [5.0, 0.0], [5.0, 5.0]])) is Reason.TOO_SHORT
    assert _refusal(np.zeros((0, 2))) is Reason.TOO_SHORT
    assert _refusal(circle(500.0).points) is Reason.TOO_LONG
    assert _refusal(np.array([[0.0, 0.0], [math.nan, 1.0], [2.0, 2.0]])) is Reason.NOT_FINITE


def test_a_wrong_shape_is_an_error() -> None:
    with pytest.raises(ValueError, match="stroke"):
        repair(np.zeros((4, 3)))


@settings(max_examples=150, deadline=None)
@given(
    st.lists(st.tuples(st.floats(-300.0, 300.0), st.floats(-300.0, 300.0)), min_size=0, max_size=30)
)
def test_any_scribble_gives_a_valid_track_or_a_reason(points: list[tuple[float, float]]) -> None:
    result = repair(np.array(points, dtype=np.float64).reshape(-1, 2))
    assert (result.track is None) != (result.problem is None)
    if result.track is not None:
        assert find_problem(result.track) is None
