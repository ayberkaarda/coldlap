# 0001: Training runs on a CPU

Status: accepted, 2026-12-23

## Context

The networks here have well under 100,000 parameters. For such sizes, copying data to a graphics card costs more than the arithmetic it saves, and most of the time goes into the simulator. A result that needs special hardware is also harder to repeat.

## Decision

Simulator and learning run on an ordinary CPU. PyTorch comes from its CPU index, so no GPU library is installed. The simulator is compiled with Numba and steps many cars in one call.

## Consequences

- Anyone can repeat a training run with one command.
- One seed has a budget of eight hours on six cores. This limits the size of the network and of the ablations.
- A training run is repeatable only on the same machine with the same number of threads, because the order of floating-point sums depends on both.
