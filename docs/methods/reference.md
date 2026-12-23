# Reference laps

A lap time means little alone. Two drivers that know the whole track in advance give it a scale.

## Computed reference

The fastest lap from a standing start is an optimal control problem. For every node of the centre line, the unknowns are the distance from the line, the angle to it, speed, steering angle, acceleration, and the time to the next node. The sum of these times is minimised. The dynamics are those of the simulator, joined by the trapezoidal rule, and the limits are the same: friction circle, engine, brakes, steering angle and rate, and the edge of the road minus half a car.

CasADi builds the problem and IPOPT solves it. The start is the path with the least total curvature and a speed profile along it.

The solver finds a **local** optimum. This page and the results therefore speak of a computed reference and never of the fastest possible lap.

### Only laps that were driven count

A plan is a claim. A tracking controller drives it in the simulator, deciding as often as the policy does, and the time comes from there. The controller sends the planned controls and corrects errors in position, direction and speed.

A plan that uses all of the grip leaves nothing for corrections. So the plan keeps a reserve, and if the car leaves the road, the next attempt keeps a larger one:

| Attempt | Grip used | Distance to the edge |
|---|---|---|
| 1 | 99 % | 0.05 m |
| 2 | 98 % | 0.10 m |
| 3 | 96 % | 0.20 m |
| 4 | 93 % | 0.30 m |
| 5 | 88 % | 0.45 m |

REFTABLE

## Hand-written driver

It follows the same least-curvature path by steering at a point ahead (pure pursuit) and follows a speed profile that uses part of the grip. This is what an afternoon of ordinary control engineering gives.

## A mistake worth noting

The path with the least curvature was first computed by minimising the second differences of its points. On one of six test tracks the result bent *more* than the centre line. Second differences also shrink when the path gets shorter, so the solver had cut distance instead of curvature. Now only the sideways part counts, divided by the square of the distance between the points.
