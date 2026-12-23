"""Typed access to the Numba compiler.

Fast-math stays off everywhere: it would let the compiler reorder sums, and results would then
differ from the TypeScript simulator and between machines.
"""

from collections.abc import Callable
from typing import cast

import numba
import numpy as np
from numpy.typing import NDArray

type Floats = NDArray[np.float64]
type Ints = NDArray[np.int64]
type Flags = NDArray[np.bool_]

prange = numba.prange


def kernel[F: Callable[..., object]](function: F) -> F:
    """Compile a function for one thread."""
    return cast("F", numba.njit(cache=True, error_model="numpy")(function))


def parallel_kernel[F: Callable[..., object]](function: F) -> F:
    """Compile a function whose `prange` loops use all threads."""
    return cast("F", numba.njit(cache=True, error_model="numpy", parallel=True)(function))
