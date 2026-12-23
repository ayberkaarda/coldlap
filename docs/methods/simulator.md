# Tracks and simulator

## Track

A track is a closed centre line with a node every metre and a half-width at every node. The generator builds the line as a periodic cubic spline; a drawing becomes a smoothed polyline. Both are then resampled, and from there on they are treated alike.

The curvature of a node is the inverse radius of the circle through it and the nodes two metres before and after it.

One validator decides whether a track may be driven:

| Rule | Limit |
|---|---|
| Length | 80 m to 1500 m |
| Radius of the centre line | at least 6 m, and at least 1.25 half-widths |
| Half-width | 2 m to 5 m |
| Ground between two parts of the road | at least 1 m |

Neighbouring nodes are always close to each other. A pair counts as touching only if the way along the road between them is longer than half a circle whose diameter is the forbidden distance. A shorter way that still comes back that close would need a bend tighter than this circle.

**Difficulty** is the total turning of the centre line in radians, weighted by 3 m divided by the half-width. An oval has about 6.

### Generator

Two families of shapes are mixed: rings (points around a centre) and mazes (the outline of a random group of grid cells). Bends that are too tight are widened. An earlier version rejected them, which left almost only ovals, because the chance that a track with many bends has no tight one is small.

Training, validation and test tracks come from separate random streams.

### Drawings

A stroke is closed where its ends come closest, smoothed, and widened where it is too tight. A line that is valid as drawn is not changed. The repair refuses a stroke if its ends are too far apart, if it would have to move by more than 8 m, or if the result breaks a rule above, and it returns the place and the reason.

## Car

A kinematic bicycle with wheelbase 1.3 m, stepped 40 times per second. All limits are accelerations, so the mass cancels out.

| Limit | Value |
|---|---|
| Steering angle and rate | 0.5 rad, 2.6 rad/s |
| Grip (radius of the friction circle) | 11 m/s² |
| Engine | 5.5 m/s² and 62 W/kg |
| Brakes | 9 m/s² |
| Drag and rolling resistance | 0.0025 v² and 0.15 m/s² |

The engine or the brakes use the friction circle first. What is left, √(grip² − a²), limits v²·tan(δ)/wheelbase. A car that asks for more turns only as much as the limit allows and is slowed by 2.5 m/s² times the relative excess.

These numbers describe an imaginary kart. They are plausible but not measured.

The step uses the mean speed and the heading in the middle of the step. A test shows that the error shrinks with the step size.

The car fails when one of its sides, 0.6 m from its centre, crosses the edge of the road.

## Sensors

- Nine distances to the edge of the road, from −90° to 90°, up to 40 m.
- The sharpest curvature in eight stretches ahead, up to 52 m. A car needs about 40 m to brake from top speed for the tightest bend.
- The half-width 5, 15 and 30 m ahead.

A ray sees only the stretch of road around the car. If another part of the track passes nearby, it stays invisible.

## Speed

`direksiyon bench` measures time steps with all sensors, including the restart of failed cars. On a Ryzen 5 7600:

| Threads | Car steps per second |
|---|---|
| 1 | 0.57 million |
| 8 | 1.67 million |
| 12 | 1.92 million |

## How it is checked

- A second simulator for one car, written from this page without compiled code, has to give the same states and distances (`tests/plain_simulator.py`).
- Speed never rises without the engine, the lateral acceleration never exceeds the grip, and cornering at the limit matches v² = grip · r.
- A mirrored world gives mirrored states and sensors.
- The number of threads changes nothing, bit for bit.
