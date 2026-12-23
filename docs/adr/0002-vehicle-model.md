# 0002: A kinematic bicycle with a friction circle

Status: accepted, 2026-12-23

## Context

A full tyre model needs parameters that nobody has measured for this imaginary car, and it needs very small time steps. A purely kinematic car can take every bend at any speed, so there is nothing to learn about braking.

## Decision

The car is a kinematic bicycle with limited steering angle and steering rate, limited engine and brakes, and drag. The sum of longitudinal and lateral acceleration is limited by a friction circle. A car that asks for more lateral acceleration than is left gets only what is left: it runs wide, and it loses speed in proportion to the excess.

## Consequences

- The car has to brake before a bend and trades braking against turning, which makes a racing line meaningful.
- The same limits can be written into the optimal control problem of the reference lap.
- Drifting, load transfer and tyre temperature do not exist. Results say nothing about real cars.
