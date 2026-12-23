# 0005: Our own PPO, and how it is shown to be correct

Status: accepted, 2026-12-23

## Context

Errors in reinforcement learning code rarely stop a program. They only make it learn worse, which looks like a hard problem. Using a library would hide the part that this project wants to show.

## Decision

Proximal policy optimisation is written here on top of PyTorch tensors and its optimiser. No reinforcement learning library is used, and no code is taken from other implementations.

Its correctness rests on tests:

1. Advantage estimation is compared with a direct sum over the definition.
2. Running out of time is treated as truncation and not as failure, and has its own test.
3. PPO solves small problems whose optimum is known before it sees a car.
4. A short training run in CI has to beat a random policy by a stated margin.

## Consequences

- The code stays small enough to read.
- Speed-ups of larger libraries are missing; the simulator is the slower part anyway.
