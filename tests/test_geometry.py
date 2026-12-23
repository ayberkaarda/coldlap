import math

import numpy as np
import pytest
from hypothesis import given
from hypothesis import strategies as st

from direksiyon.track import geometry
from tests.shapes import circle, stadium


@pytest.mark.parametrize("radius", [6.0, 15.0, 80.0])
def test_curvature_of_a_circle(radius: float) -> None:
    left = circle(radius)
    # Nodes on a polyline inside the circle, so the radius is very slightly smaller.
    np.testing.assert_allclose(left.curvature, 1.0 / radius, rtol=2e-3)
    np.testing.assert_allclose(circle(radius, clockwise=True).curvature, -1.0 / radius, rtol=2e-3)
    assert left.length == pytest.approx(2.0 * math.pi * radius, rel=5e-3)


@given(st.floats(0.3, 3.0), st.booleans())
def test_resampling_keeps_length_and_ends(spacing: float, closed: bool) -> None:
    line = stadium(40.0, 12.0)
    result = geometry.resample(line, spacing, closed)
    assert geometry.length(result, closed) == pytest.approx(geometry.length(line, closed), rel=0.01)
    np.testing.assert_allclose(result[0], line[0], atol=1e-12)
    if not closed:
        np.testing.assert_allclose(result[-1], line[-1], atol=1e-9)
    gaps = np.hypot(*np.diff(result, axis=0).T)
    assert gaps.max() <= gaps.mean() * 1.01


def test_smoothing_keeps_the_centre_and_shrinks_noise() -> None:
    noise = np.random.default_rng(3).normal(0.0, 0.4, (len(circle(20.0)), 2))
    rough = circle(20.0).points + noise
    result = geometry.smooth(rough, 2.0)
    np.testing.assert_allclose(result.mean(axis=0), rough.mean(axis=0), atol=1e-9)
    assert np.abs(geometry.curvature(result)).max() < np.abs(geometry.curvature(rough)).max() / 3


def test_easing_widens_tight_bends_only() -> None:
    square = np.array([[0.0, 0.0], [60.0, 0.0], [60.0, 60.0], [0.0, 60.0]])
    eased, wide_enough = geometry.ease(square, 6.5, 1.0)
    assert wide_enough
    assert np.abs(geometry.curvature(eased)).max() <= 1.0 / 6.5
    # The middles of the sides are far from any corner and do not move.
    for middle in ([30.0, 0.0], [60.0, 30.0], [30.0, 60.0], [0.0, 30.0]):
        across = 1 if middle[0] == 30.0 else 0
        nearest = eased[np.argmin(np.hypot(*(eased - middle).T))]
        assert nearest[across] == pytest.approx(middle[across], abs=1e-6)


def test_easing_reports_a_line_that_cannot_be_widened() -> None:
    # Two straights 8 m apart cannot be joined by a bend with a radius of 6.5 m.
    _, wide_enough = geometry.ease(stadium(60.0, 4.0), 6.5, 1.0)
    assert not wide_enough
