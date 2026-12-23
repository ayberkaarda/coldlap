"""Stored reference lap times. Reading them needs no solver."""

import numpy as np
from pydantic import BaseModel, ConfigDict

from coldlap import provenance


class ReferenceTimes(BaseModel):
    """Reference lap times of the first tracks of a split, for the evaluation."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    split: str
    times: tuple[float | None, ...]
    """Seconds per track, or None where no reference was found."""
    attempts: tuple[int, ...]
    """Attempts per track, including the successful one."""
    unsolved: int
    rejected: int
    origin: provenance.Provenance

    def array(self) -> np.ndarray[tuple[int], np.dtype[np.float64]]:
        """Times with NaN where there is no reference."""
        return np.array([np.nan if t is None else t for t in self.times])
