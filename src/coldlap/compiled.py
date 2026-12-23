"""Typed access to the Numba compiler.

Fast-math stays off everywhere: it would let the compiler reorder sums, and results would then
differ from the TypeScript simulator and between machines.
"""

import hashlib
import os
from collections.abc import Callable
from pathlib import Path
from typing import cast

import numba
import numpy as np
from numba.core import config as numba_config
from numpy.typing import NDArray

type Floats = NDArray[np.float64]
type Ints = NDArray[np.int64]
type Flags = NDArray[np.bool_]

prange = numba.prange


def source_digest(package: Path) -> str:
    """A short name for the present state of the source code."""
    digest = hashlib.sha256()
    for file in sorted(package.rglob("*.py")):
        digest.update(file.relative_to(package).as_posix().encode())
        digest.update(file.read_bytes())
    return digest.hexdigest()[:16]


if "NUMBA_CACHE_DIR" not in os.environ:
    # Numba only notices changes in the file of a function, not in functions that it calls from
    # other files. It would then go on with the old physics. Each state of the code gets a cache.
    _package = Path(__file__).parent
    cache = _package / "__pycache__" / f"compiled-{source_digest(_package)}"
    numba_config.CACHE_DIR = str(cache)  # type: ignore[attr-defined]


def kernel[F: Callable[..., object]](function: F) -> F:
    """Compile a function for one thread."""
    return cast("F", numba.njit(cache=True, error_model="numpy")(function))


def parallel_kernel[F: Callable[..., object]](function: F) -> F:
    """Compile a function whose `prange` loops use all threads."""
    return cast("F", numba.njit(cache=True, error_model="numpy", parallel=True)(function))
