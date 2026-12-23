"""What the policy receives, in the frame of the car and in physical units.

Nothing here identifies a track. Lap time, position and the distance driven are left out on
purpose. Scaling belongs to the policy, because its statistics are exported with it.
"""

from direksiyon.compiled import Floats
from direksiyon.sim import road, vehicle
from direksiyon.sim.batch import Fleet

NAMES = (
    *(f"distance_{round(angle * 57.29577951308232):+d}" for angle in road.RAY_ANGLES),
    *(f"curvature_{metres}" for metres in road.CURVE_WINDOWS[:-1]),
    *(f"half_width_{metres}" for metres in road.WIDTH_AHEAD),
    "speed",
    "steer",
    "slip",
)
SIZE = len(NAMES)
"""Order and number of the inputs. The exported policy names them, and a mismatch is refused."""


def observe(fleet: Fleet, out: Floats) -> None:
    """Write one row per car into `out`."""
    fleet.sense(out[:, : road.SENSORS])
    out[:, road.SENSORS :] = fleet.state[:, [vehicle.SPEED, vehicle.STEER, vehicle.SLIP]]
