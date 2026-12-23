# 0004: Two simulators that are kept equal by golden vectors

Status: accepted, 2026-12-23

## Context

Training needs a fast batched simulator in Python. The playground has to run in the browser without a server. Compiling the Python code for the browser would add a large download.

## Decision

The simulator, the sensors and the repair of drawings exist twice: in Python and in TypeScript. Python writes golden vectors, which are inputs with the expected outputs, and tests in the browser compare the TypeScript version with them.

Parity is tested for single steps from the same state. `sin`, `cos` and `tan` may differ in the last digit between the two languages, and a closed control loop amplifies such differences over a lap, so equal laps cannot be expected.

## Consequences

- Every change of the physics has to be made twice. CI fails if one side is forgotten or the vectors are stale.
- The tolerance per step is stated in the test.
