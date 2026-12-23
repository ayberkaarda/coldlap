"""Where a result comes from: commit, machine, threads and versions.

Every published figure carries this record, so that it can be traced and repeated.
"""

import os
import platform
import shutil
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

from pydantic import BaseModel, ConfigDict

if sys.platform == "win32":
    import winreg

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


def _processor() -> str:
    """The name on the box. `platform` only knows family and model numbers."""
    if sys.platform == "win32":
        key = r"HARDWARE\DESCRIPTION\System\CentralProcessor\0"
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, key) as opened:
            return str(winreg.QueryValueEx(opened, "ProcessorNameString")[0]).strip()
    else:  # noqa: RET505 - the type checker skips a branch, but not code after a return
        for line in Path("/proc/cpuinfo").read_text(encoding="utf-8").splitlines():
            if line.startswith("model name"):
                return line.partition(":")[2].strip()
        return platform.machine()


def collect() -> Provenance:
    """Describe the current commit, machine and versions."""
    return Provenance(
        commit=_git("rev-parse", "HEAD"),
        modified=bool(_git("status", "--porcelain", "--untracked-files=no")),
        system=f"{platform.system()} {platform.release()}",
        processor=_processor(),
        logical_processors=os.cpu_count() or 1,
        python=platform.python_version(),
        packages={name: version(name) for name in PACKAGES},
    )
