"""The minimum-time lap as an optimal control problem.

The car is described along the centre line: distance from it, angle to it, speed and steering
angle at every node. The unknown durations between the nodes are part of the problem, which also
works for a standing start. Dynamics and limits are those of `sim.vehicle`.

The solver finds a local optimum. The result is called a computed reference and not the fastest
possible lap.
"""

from dataclasses import dataclass

import casadi as ca
import numpy as np

from coldlap.compiled import Floats
from coldlap.reference.line import minimum_curvature, speed_profile
from coldlap.sim import vehicle as car
from coldlap.track import Track


@dataclass(frozen=True)
class Margins:
    """What is kept in reserve, so that a real driver can correct small errors."""

    grip: float
    """Share of the grip that may be used."""
    edge: float
    """Metres between the side of the car and the edge of the road."""


@dataclass(frozen=True, eq=False)
class Plan:
    """A planned lap. All arrays have one value per node, plus one at the finish line."""

    time: Floats
    offset: Floats
    angle: Floats
    """Heading of the car minus the direction of the road."""
    speed: Floats
    steer: Floats
    push: Floats
    """Acceleration by engine or brakes, in m/s²."""


class SolverError(RuntimeError):
    """The solver did not converge."""


def plan_lap(track: Track, margins: Margins) -> Plan:
    """Solve for the fastest lap from a standing start on the centre line."""
    count = len(track)
    nodes = np.arange(count + 1) % count
    bend = track.curvature[nodes]
    room = track.half_width[nodes] - car.HALF_WIDTH - margins.edge
    grip = car.GRIP * margins.grip

    problem = ca.Opti()
    offset, angle, speed, steer, push = (problem.variable(count + 1) for _ in range(5))
    rate, duration = problem.variable(count), problem.variable(count)

    turning = ca.tan(steer) / car.WHEELBASE
    along = speed * ca.cos(angle) / (1.0 - offset * bend)
    derivative = {
        "offset": speed * ca.sin(angle),
        "angle": speed * turning - bend * along,
        "speed": push - car.DRAG * speed**2 - car.ROLLING,
    }
    states = {"offset": offset, "angle": angle, "speed": speed}

    def mean(values: ca.MX) -> ca.MX:
        return (values[:-1] + values[1:]) / 2.0

    problem.subject_to(duration * mean(along) == track.spacing)
    for name, state in states.items():
        problem.subject_to(state[1:] - state[:-1] == duration * mean(derivative[name]))
    problem.subject_to(steer[1:] - steer[:-1] == duration * rate)

    problem.subject_to(problem.bounded(-room, offset, room))
    problem.subject_to(problem.bounded(-1.0, angle, 1.0))
    problem.subject_to(problem.bounded(0.0, speed, 1.2 * car.TOP_SPEED))
    problem.subject_to(problem.bounded(-car.MAX_STEER, steer, car.MAX_STEER))
    problem.subject_to(problem.bounded(-car.STEER_RATE, rate, car.STEER_RATE))
    problem.subject_to(problem.bounded(-car.MAX_BRAKE, push, car.MAX_DRIVE))
    problem.subject_to(push * speed <= car.MAX_POWER)
    problem.subject_to((speed**2 * turning / grip) ** 2 + (push / grip) ** 2 <= 1.0)
    problem.subject_to(problem.bounded(1e-3, duration, 5.0))
    problem.subject_to(offset[0] == 0.0)
    problem.subject_to(angle[0] == 0.0)
    problem.subject_to(speed[0] == 0.0)
    problem.subject_to(steer[0] == 0.0)

    # The small second term prefers calm steering among laps that are equally fast.
    problem.minimize(ca.sum1(duration) + 1e-4 * ca.sumsqr(rate) * track.spacing / 10.0)

    line = minimum_curvature(track, margins.edge + 0.1)
    guess = speed_profile(line, 0.9 * grip)[nodes]
    guess[-1] = guess[-2]
    problem.set_initial(offset, line.offset[nodes])
    problem.set_initial(speed, guess)
    problem.set_initial(steer, np.arctan(line.curvature[nodes] * car.WHEELBASE))
    problem.set_initial(duration, 2.0 * line.gaps / np.maximum(guess[1:] + guess[:-1], 1.0))

    problem.solver(
        "ipopt",
        {"print_time": False, "expand": True},
        {"print_level": 0, "sb": "yes", "max_iter": 600, "tol": 1e-6, "mu_strategy": "adaptive"},
    )
    try:
        solution = problem.solve()
    except RuntimeError as error:
        raise SolverError(str(problem.stats()["return_status"])) from error

    def value(variable: ca.MX) -> Floats:
        return np.asarray(solution.value(variable), dtype=np.float64)

    return Plan(
        time=np.concatenate([[0.0], np.cumsum(value(duration))]),
        offset=value(offset),
        angle=value(angle),
        speed=value(speed),
        steer=value(steer),
        push=value(push),
    )
