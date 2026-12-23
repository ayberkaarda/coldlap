"""Where a result comes from: commit, machine, threads and versions.

Every published figure carries this record, so that it can be traced and repeated.
"""

import os
import platform
import shutil
import subprocess
from importlib.metadata import version

from pydantic import BaseModel, ConfigDict

PACKAGES = ("numpy", "numba", "torch", "scipy")


class Provenance(BaseModel):
    """The origin of a stored result."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    commit: str | None
    """Hash of the checked-out commit, or None outside a repository."""
    modified: bool
    """True if tracked files differ from the commit."""
    system: str
    processor: str
    logical_processors: int
    python: str
    packages: dict[str, str]


def _git(*arguments: str) -> str | None:
    executable = shutil.which("git")
    if executable is None:
        return None
    result = subprocess.run(  # noqa: S603 - fixed program, arguments from this module only
        [executable, *arguments], capture_output=True, text=True, check=False
    )
    return result.stdout.strip() if result.returncode == 0 else None


def collect() -> Provenance:
    """Describe the current commit, machine and versions."""
    return Provenance(
        commit=_git("rev-parse", "HEAD"),
        modified=bool(_git("status", "--porcelain", "--untracked-files=no")),
        system=f"{platform.system()} {platform.release()}",
        processor=platform.processor() or platform.machine(),
        logical_processors=os.cpu_count() or 1,
        python=platform.python_version(),
        packages={name: version(name) for name in PACKAGES},
    )
