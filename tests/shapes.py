"""Simple tracks and lines with known properties."""

import math

import numpy as np

from direksiyon.compiled import Floats
from direksiyon.track import Track


def circle(radius: float, half_width: float = 3.0, clockwise: bool = False) -> Track:
    angle = np.linspace(0.0, 2.0 * math.pi, 2000, endpoint=False)
    line = radius * np.column_stack([np.cos(angle), np.sin(angle)])
    return Track.from_line(line[::-1] if clockwise else line, half_width)


def stadium(straight: float, radius: float) -> Floats:
    """Two straights joined by half circles, driven anticlockwise."""
    turn = np.linspace(-math.pi / 2, math.pi / 2, 60)
    right = np.column_stack([straight / 2 + radius * np.cos(turn), radius * np.sin(turn)])
    return np.vstack([right, -right])
