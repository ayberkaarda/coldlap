"""The car: a kinematic bicycle with a friction circle.

All limits are accelerations, so the mass cancels out. The state is a row of six numbers. The
playground has a TypeScript version of this file.
"""

import math

from direksiyon.compiled import Floats, kernel

TIME_STEP = 0.025
WHEELBASE = 1.3
HALF_WIDTH = 0.6
MAX_STEER = 0.5
STEER_RATE = 2.6
GRIP = 11.0
"""Radius of the friction circle, in m/s²."""
MAX_DRIVE = 5.5
MAX_POWER = 62.0
"""Engine power per mass, in W/kg."""
MAX_BRAKE = 9.0
DRAG = 0.0025
ROLLING = 0.15
SCRUB = 2.5
"""Deceleration of a car that asks for twice the lateral grip it has, in m/s²."""

X, Y, HEADING, SPEED, STEER, SLIP = range(6)
STATE_SIZE = 6


@kernel
def step_vehicle(state: Floats, steering: float, pedal: float, dt: float) -> None:
    """Advance one car by `dt` seconds.

    `steering` and `pedal` lie between -1 and 1. Positive values steer to the left and accelerate.

    The engine or the brakes take their part of the friction circle first, and the rest is left
    for cornering. A car that needs more lateral acceleration than that turns less than its wheels
    point, so it runs wide, and it loses speed in proportion to the excess. `SLIP` stores the
    excess: 0 while the car holds, up to 1.
    """
    steering = min(1.0, max(-1.0, steering))
    pedal = min(1.0, max(-1.0, pedal))
    speed = state[SPEED]

    change = steering * MAX_STEER - state[STEER]
    most = STEER_RATE * dt
    state[STEER] += min(most, max(-most, change))

    if pedal > 0.0:
        tyres = pedal * min(MAX_DRIVE, MAX_POWER / max(speed, 0.1))
    else:
        tyres = pedal * MAX_BRAKE

    turning = math.tan(state[STEER]) / WHEELBASE
    wanted = speed * speed * abs(turning)
    available = math.sqrt(GRIP * GRIP - tyres * tyres)
    slip = 0.0
    if wanted > available:
        turning *= available / wanted
        slip = min(1.0, wanted / available - 1.0)
    state[SLIP] = slip

    acceleration = tyres - DRAG * speed * speed - ROLLING - SCRUB * slip
    after = max(0.0, speed + acceleration * dt)
    middle = 0.5 * (speed + after)
    turned = middle * turning * dt
    direction = state[HEADING] + 0.5 * turned
    state[X] += middle * math.cos(direction) * dt
    state[Y] += middle * math.sin(direction) * dt
    # Kept within half a turn, so that long drives do not lose precision.
    state[HEADING] = (state[HEADING] + turned + math.pi) % (2.0 * math.pi) - math.pi
    state[SPEED] = after


def _top_speed() -> float:
    low, high = 1.0, 200.0
    for _ in range(60):
        middle = 0.5 * (low + high)
        if min(MAX_DRIVE, MAX_POWER / middle) > DRAG * middle * middle + ROLLING:
            low = middle
        else:
            high = middle
    return low


TOP_SPEED = _top_speed()
"""Speed at which drag uses up the engine power, in m/s."""
