import numpy as np

from coldlap.track import find_problem
from coldlap.track.drawing import repair
from coldlap.track.hand import draw, drawings


def test_strokes_are_repeatable_and_need_repair() -> None:
    np.testing.assert_array_equal(draw(3), draw(3))
    strokes = [draw(i) for i in range(20)]
    assert len({len(stroke) for stroke in strokes}) > 10
    # The ends of a stroke do not meet.
    gaps = [float(np.hypot(*(stroke[0] - stroke[-1]))) for stroke in strokes]
    assert np.median(gaps) > 1.0


def test_accepted_strokes_become_tracks() -> None:
    accepted, refused = drawings(15)
    assert len(accepted) == 15
    assert refused >= 0
    for stroke in accepted:
        track = repair(stroke).track
        assert track is not None
        assert find_problem(track) is None
