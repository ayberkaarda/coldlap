"""One car, written directly from the documentation, slow and without compiled code.

It shares constants with the batched simulator but no function.
"""

import math
from dataclasses import dataclass, field

from direksiyon.sim import road, vehicle
from direksiyon.track import Track

type Point = tuple[float, float]


@dataclass
class PlainCar:
    track: Track
    node: int
    x: float = field(init=False)
    y: float = field(init=False)
    heading: float = field(init=False)
    speed: float = 0.0
    steer: float = 0.0
    slip: float = 0.0
    progress: float = 0.0
    offset: float = 0.0
    failed: bool = False
    along: float = field(init=False)

    def __post_init__(self) -> None:
        self.x, self.y = self._node(self.node)
        tx, ty = self.track.tangent[self.node]
        self.heading = math.atan2(ty, tx)
        self.along = float(self.node)

    def _node(self, i: int) -> Point:
        x, y = self.track.points[i % len(self.track)]
        return float(x), float(y)

    def _edge(self, i: int, side: int) -> Point:
        i %= len(self.track)
        x, y = self._node(i)
        tx, ty = self.track.tangent[i]
        width = side * float(self.track.half_width[i])
        return x - float(ty) * width, y + float(tx) * width

    def _nearest(self) -> tuple[float, float]:
        """Position along the whole centre line in nodes, and the offset."""
        best = (math.inf, 0.0, 0.0)
        for i in range(len(self.track)):
            (ax, ay), (bx, by) = self._node(i), self._node(i + 1)
            size = math.dist((ax, ay), (bx, by))
            ux, uy = (bx - ax) / size, (by - ay) / size
            part = min(size, max(0.0, (self.x - ax) * ux + (self.y - ay) * uy))
            distance = math.dist((self.x, self.y), (ax + part * ux, ay + part * uy))
            left = (self.y - ay) * ux - (self.x - ax) * uy
            if distance < best[0]:
                best = (distance, i + part / size, math.copysign(distance, left))
        return best[1], best[2]

    def step(self, steering: float, pedal: float) -> None:
        if self.failed:
            return
        dt = vehicle.TIME_STEP
        target = steering * vehicle.MAX_STEER
        reach = vehicle.STEER_RATE * dt
        self.steer = max(self.steer - reach, min(self.steer + reach, target))

        if pedal > 0:
            tyres = pedal * min(vehicle.MAX_DRIVE, vehicle.MAX_POWER / max(self.speed, 0.1))
        else:
            tyres = pedal * vehicle.MAX_BRAKE
        curvature = math.tan(self.steer) / vehicle.WHEELBASE
        lateral = self.speed**2 * curvature
        limit = math.sqrt(vehicle.GRIP**2 - tyres**2)
        self.slip = min(1.0, max(0.0, abs(lateral) / limit - 1.0))
        if abs(lateral) > limit:
            curvature = math.copysign(limit, lateral) / self.speed**2
        resistance = vehicle.DRAG * self.speed**2 + vehicle.ROLLING + vehicle.SCRUB * self.slip

        after = max(0.0, self.speed + (tyres - resistance) * dt)
        distance = (self.speed + after) / 2 * dt
        self.x += distance * math.cos(self.heading + distance * curvature / 2)
        self.y += distance * math.sin(self.heading + distance * curvature / 2)
        self.heading = math.remainder(self.heading + distance * curvature, math.tau)
        self.speed = after

        along, self.offset = self._nearest()
        nodes = len(self.track)
        self.progress += math.remainder(along - self.along, nodes) * self.track.spacing
        self.along = along
        i, part = int(along), along % 1.0
        width = self.track.half_width
        edge = float(width[i % nodes]) * (1 - part) + float(width[(i + 1) % nodes]) * part
        self.failed = abs(self.offset) + vehicle.HALF_WIDTH > edge

    def rays(self) -> list[float]:
        """Distances to the edge, by solving two equations for every ray and edge."""
        segment = int(self.along)
        distances = []
        for angle in road.RAY_ANGLES:
            dx = math.cos(self.heading + float(angle))
            dy = math.sin(self.heading + float(angle))
            nearest = road.RAY_RANGE
            for side in (1, -1):
                for k in range(-road.RAY_BACK, road.RAY_AHEAD):
                    ax, ay = self._edge(segment + k, side)
                    bx, by = self._edge(segment + k + 1, side)
                    ex, ey = bx - ax, by - ay
                    determinant = ex * dy - ey * dx
                    if determinant == 0.0:
                        continue
                    t = (ex * (ay - self.y) - ey * (ax - self.x)) / determinant
                    s = (dx * (ay - self.y) - dy * (ax - self.x)) / determinant
                    if t >= 0.0 and 0.0 <= s <= 1.0:
                        nearest = min(nearest, t)
            distances.append(nearest)
        return distances
